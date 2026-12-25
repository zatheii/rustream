#!/bin/bash
# Builds Rustream.app for Apple and Intel Macs, and zips it as Rustream-mac.zip. Runs on a Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
export MACOSX_DEPLOYMENT_TARGET=13.0
export RUSTFLAGS="--remap-path-prefix=$PWD=rustream --remap-path-prefix=$HOME=home"
version=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
rustup target add aarch64-apple-darwin x86_64-apple-darwin
for arch in aarch64 x86_64; do cargo build --release --locked --target $arch-apple-darwin; done

out=target/mac app=target/mac/Rustream.app
rm -rf $out; mkdir -p $app/Contents/MacOS $app/Contents/Resources $out/Rustream.iconset
lipo -create -output $app/Contents/MacOS/Rustream target/{aarch64,x86_64}-apple-darwin/release/rustream
for s in 16 32 128 256 512; do
  sips -z $s $s assets/icon-mac.png --out $out/Rustream.iconset/icon_${s}x$s.png >/dev/null
  sips -z $((s*2)) $((s*2)) assets/icon-mac.png --out $out/Rustream.iconset/icon_${s}x$s@2x.png >/dev/null
done
iconutil -c icns $out/Rustream.iconset -o $app/Contents/Resources/Rustream.icns
sed "s/VERSION/$version/g" mac/Info.plist > $app/Contents/Info.plist
plutil -lint $app/Contents/Info.plist
# No paid Apple certificate: signed without an identity, which Apple's own chips require as a minimum.
codesign --force --sign - $app
codesign --verify --strict --verbose=2 $app
ditto -c -k --keepParent $app $out/Rustream-mac.zip
lipo -info $app/Contents/MacOS/Rustream
ls -l $out/Rustream-mac.zip
