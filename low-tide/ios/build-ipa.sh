#!/bin/sh
# Builds LowTide.ipa on Linux with stock clang and lld. No Xcode, no Apple SDK:
# stubs/ holds hand-written lists of the few system symbols the app links against.
# The result is NOT signed by Apple. Install it with a sideloading tool that re-signs it.
set -eu
cd "$(dirname "$0")"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/Payload/LowTide.app"
mkdir -p "$APP"

python3 ../build.py >/dev/null
clang -target arm64-apple-ios15.0 -fno-objc-arc -fno-stack-protector -fno-modules -Os \
  -Wall -Wno-objc-root-class -c main.m -o "$WORK/main.o"
ld64.lld-18 -arch arm64 -platform_version ios 15.0 17.0 -syslibroot stubs \
  -lSystem -lobjc -framework CoreFoundation -framework Foundation -framework UIKit -framework WebKit \
  -fixup_chains -headerpad 0x4000 -adhoc_codesign -o "$APP/LowTide" "$WORK/main.o"

cp Info.plist "$APP/Info.plist"
printf 'APPL????' > "$APP/PkgInfo"
cp ../app/index.html "$APP/index.html"
python3 - "$APP" <<'PY'
import sys
from PIL import Image, ImageDraw
# Same picture as the web icon: a dark sky over a low water level. No transparency.
def icon(px):
    s = px / 512
    im = Image.new("RGB", (px, px), "#0e1618")
    d = ImageDraw.Draw(im)
    d.rectangle([0, round(318 * s), px, px], fill="#8fb3ac")
    d.rectangle([0, round(318 * s), px, round(328 * s)], fill="#b4cdc8")
    d.rectangle([0, round(408 * s), px, px], fill="#6f958e")
    return im
app = sys.argv[1]
icon(120).save(app + "/AppIcon60x60@2x.png")
icon(180).save(app + "/AppIcon60x60@3x.png")
PY

rm -f LowTide.ipa
(cd "$WORK" && zip -qr9 out.ipa Payload)
cp "$WORK/out.ipa" LowTide.ipa
echo "built $(pwd)/LowTide.ipa"
