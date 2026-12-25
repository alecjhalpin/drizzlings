#!/bin/bash
# Installs the simulator build, opens it twice, and checks it stays open and logs no script errors.
# Usage: ios-smoke.sh path/to/App.app output-folder   (macOS with Xcode only)
set -euo pipefail
APP=$1 OUT=$2 ID=com.drizzlings.game
mkdir -p "$OUT"

SIM=$(xcrun simctl list devices available -j | node -e '
  const all = Object.entries(JSON.parse(require("fs").readFileSync(0)).devices)
    .filter(([os]) => os.includes("iOS")).flatMap(([os, l]) => l.map(d => ({ ...d, os })));
  const d = all.filter(d => /iPhone .*Pro Max/.test(d.name)).pop() || all.filter(d => /iPhone/.test(d.name)).pop();
  if (!d) process.exit(1);
  console.error("Using", d.name, d.os.split(".").pop());
  console.log(d.udid);')
xcrun simctl bootstatus "$SIM" -b > /dev/null
xcrun simctl install "$SIM" "$APP"

for run in 1 2; do
  # A terminal-style console, so log lines arrive as they happen.
  xcrun simctl launch --console-pty --terminate-running-process "$SIM" "$ID" > "$OUT/run$run.log" 2>&1 &
  sleep 30
  xcrun simctl io "$SIM" screenshot "$OUT/run$run.png"
  LC_ALL=C awk -v r="$run" 'NR <= 80 { print "[run " r "] " substr($0, 1, 240) }' "$OUT/run$run.log"
  xcrun simctl spawn "$SIM" launchctl list | grep "$ID" || { echo "The app closed itself on run $run"; exit 1; }
  grep -q 'WebView loaded' "$OUT/run$run.log" || { echo "The game never finished loading on run $run"; exit 1; }
done

# A blank screen compresses to almost nothing.
[ "$(stat -f %z "$OUT/run2.png")" -gt 150000 ] || { echo "The screen looks blank"; exit 1; }
BAD='⚡️ +(❌|ERROR|\[error\])|JS ERROR|JavaScript Error|JS Eval error|No such module|No method found|does not respond to method|not implemented'
if grep -hE "$BAD" "$OUT"/run*.log; then echo "Script errors found"; exit 1; fi
echo "The app opened twice, stayed open and logged no script errors"
