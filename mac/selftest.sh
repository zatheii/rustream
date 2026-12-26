#!/bin/bash
# Opens a test build on a Mac nobody is sitting at, clicks through it, and leaves a log and pictures in target/selftest.
set -uo pipefail
cd "$(dirname "$0")/.."
root=$PWD out=$PWD/target/selftest; rm -rf "$out"; mkdir -p "$out"
target=$(uname -m | sed s/arm64/aarch64/)-apple-darwin
cargo build --release --locked --features selftest --target $target || exit 1
cp -R target/mac/Rustream.app "$out/Test.app"
cp "target/$target/release/rustream" "$out/Test.app/Contents/MacOS/Rustream"
codesign --force --sign - "$out/Test.app"
data="$HOME/Library/Application Support/Rustream"; mkdir -p "$data"; echo '{"settings":{"startMuted":true}}' > "$data/settings.json"
cd "$out"
open --env RUSTREAM_SELFTEST="$root/mac/selftest.js" --env RUSTREAM_SELFTEST_LOG="$out/log.txt" --env HOME="$HOME" "$out/Test.app"
for i in $(seq 1 2400); do
  sleep 0.25
  for name in $(sed -n 's/^shot //p' log.txt 2>/dev/null); do [ -e "$name.png" ] || screencapture -x "$name.png" || touch "$name.png"; done
  if [ ! -e keys ] && grep -q '^please press the keys' log.txt 2>/dev/null; then touch keys; open -a Finder; sleep 1; osascript -e 'tell application "System Events" to key code 46 using {control down, option down}' 2>&1 | sed 's/^/keys: /' >> log.txt; sleep 1; open "$out/Test.app"; fi
  if [ ! -e dock ] && grep -q '^please click the Dock' log.txt 2>/dev/null; then touch dock; open "$out/Test.app"; fi
  grep -q '^done' log.txt 2>/dev/null && break
done
agent="$HOME/Library/LaunchAgents/io.github.zatheii.rustream.plist"; echo "opens at login: $(plutil -lint "$agent" 2>&1)" >> log.txt; rm -f "$agent"
port=$(lsof -nP -iTCP -sTCP:LISTEN -a -c Rustream 2>/dev/null | sed -n 's/.*127.0.0.1:\([0-9]*\).*/\1/p' | head -1)
echo "page server without its folder: $(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$port/state.js")" >> log.txt
echo "keychain: $(security find-generic-password -s Rustream >/dev/null 2>&1 && echo item || echo none)" >> log.txt
echo "still running: $(pgrep -x Rustream | wc -l | tr -d ' ')" >> log.txt
osascript -e 'tell application id "io.github.zatheii.rustream" to quit'; sleep 3
echo "after quit: $(pgrep -x Rustream | wc -l | tr -d ' ')" >> log.txt
echo "window file: $(cat "$data/window.json" 2>/dev/null)" >> log.txt
ls "$HOME/Library/Logs/DiagnosticReports" 2>/dev/null | grep -i rustream && cp "$HOME/Library/Logs/DiagnosticReports/"*ustream* . 
rm -rf Test.app; cat log.txt; grep -q '^done' log.txt
