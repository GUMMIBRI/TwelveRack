#!/bin/bash
# Build on the target Mac. No account, signing key, hardware or DFU required.
set -euo pipefail
cd "$(dirname "$0")/.."
arch="$1"
case "$arch:$(uname -m)" in
  arm64:arm64) cpu=arm64; label=Apple-Silicon; digest=84f1ec67f762bcdefc201c230cbbf289259e9e095ff7327094f6a3c9776a9cb2 ;;
  x64:x86_64) cpu=x86_64; label=Intel; digest=f95e531c5e2c6ecc4f867b9b8f3e5d636115e4f4cd55b34acc74ff43e6119a5b ;;
  *) echo 'Run on a Mac of the requested architecture' >&2; exit 1 ;;
esac
base="$(mktemp -d)"
mkdir -p dist "$base/classes" "$base/release"
zip="$PWD/dist/Twelve-Edit-Mac-Experimental-3-$label.zip"
test ! -e "$zip"
ver=45.8.3
curl -fsSL --retry 3 "https://github.com/electron/electron/releases/download/v$ver/electron-v$ver-darwin-$arch.zip" -o "$base/e.zip"
echo "$digest  $base/e.zip" | shasum -a 256 -c -
ditto -x -k "$base/e.zip" "$base/electron"
shell="$base/electron/Electron.app/Contents/MacOS/Electron"
lipo "$shell" -verify_arch "$cpu"
node tools/test-twelve.js
bash ../uploader/mac-check.sh --self-test
status=0
bash ../uploader/mac-check.sh || status=$?
test "$status" = 4  # No rack on a hosted runner
"$shell" tools/smoke-twelve.js
app="$base/release/Twelve Edit.app"
ditto "$base/electron/Electron.app" "$app"
resources="$app/Contents/Resources"
dest="$resources/app"
mkdir -p "$dest/assets" "$dest/assets-local"
if test -f "$resources/default_app.asar"; then mv "$resources/default_app.asar" "$base/default.asar"; fi
cp main.js preload.js LICENSE NOTICE LICENSE-GPL-3.0.txt LICENSING.md README.md "$dest/"
cp -R src "$dest/"
cp assets/icon.png "$dest/assets/"
cp CREDITS.md MACOS.md "$base/release/"
cp "$base/electron/LICENSE" "$base/release/Electron-LICENSE.txt"
cp "$base/electron/LICENSES.chromium.html" "$base/release/"
cp ../uploader/mac-check.sh "$base/release/"
node -e "const p=require('./package.json');p.version='1.1.0-mac.3';delete p.scripts;delete p.build;delete p.dependencies;delete p.devDependencies;require('fs').writeFileSync(process.argv[1],JSON.stringify(p))" "$dest/package.json"
javac -encoding UTF-8 -d "$base/classes" ElevenRackBridge.java
jar --create --file "$dest/TwelveRackBridge.jar" --main-class ElevenRackBridge -C "$base/classes" .
rt="$dest/assets-local/runtime"
jlink --add-modules java.desktop,jdk.httpserver --no-man-pages --no-header-files --strip-debug --output "$rt"
lipo "$rt/bin/java" -verify_arch "$cpu"
"$rt/bin/java" -version
test -f "$rt/lib/libjsound.dylib"
cp "$JAVA_HOME/release" "$base/release/Java-build.txt"
plist="$app/Contents/Info.plist"
for key in CFBundleName CFBundleDisplayName; do
  plutil -replace "$key" -string 'Twelve Edit' "$plist"
done
plutil -replace CFBundleIdentifier -string com.gummibri.twelveedit "$plist"
plutil -replace CFBundleShortVersionString -string 1.1.0 "$plist"
plutil -replace CFBundleVersion -string 1.1.0.3 "$plist"
plutil -replace CFBundleExecutable -string 'Twelve Edit' "$plist"
mv "$app/Contents/MacOS/Electron" "$app/Contents/MacOS/Twelve Edit"
plutil -lint "$plist"
plutil -p "$plist" | grep -i minimum || true
mkdir "$base/Editor.iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" assets/icon.png --out "$base/Editor.iconset/icon_${size}x${size}.png" >/dev/null
  sips -z "$((size*2))" "$((size*2))" assets/icon.png --out "$base/Editor.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$base/Editor.iconset" -o "$resources/TwelveEdit.icns"
plutil -replace CFBundleIconFile -string TwelveEdit.icns "$plist"
# Ad-hoc only. This does not provide a Developer ID or notarization.
codesign --force --deep --sign - --timestamp=none "$app"
codesign --verify --deep --strict --verbose=2 "$app"
ditto -c -k --norsrc "$base/release" "$zip"
ditto -x -k "$zip" "$base/unzipped"
codesign --verify --deep --strict "$base/unzipped/Twelve Edit.app"
python3 tools/check-mac.py "$base/unzipped/Twelve Edit.app"
shasum -a 256 "$zip"
