#!/bin/bash
set -euo pipefail
APP=build/Build/Products/Debug-iphonesimulator/App.app ID=com.drizzlings.game
SIM=$(xcrun simctl list devices available -j | node -e 'const l=Object.entries(JSON.parse(require("fs").readFileSync(0)).devices).filter(([o])=>o.includes("iOS")).flatMap(([,d])=>d);console.log((l.filter(d=>/iPhone .*Pro$/.test(d.name)).pop()||l.filter(d=>/iPhone/.test(d.name)).pop()).udid)')
xcrun simctl bootstatus "$SIM" -b > /dev/null
HTML=$(find "$APP" -name index.html -path '*public*' | head -1); cp "$HTML" orig.html
t0=$SECONDS
note() { echo "@ $((SECONDS-t0))s $*"; }
lim() { local n=$1; shift; perl -e 'alarm shift; exec @ARGV or die' "$n" "$@"; } # stop a step that hangs
tour() { # mode, then the seconds to wait before each picture
  local m=$1 n=0 s; shift
  node -e 'const f=require("fs");const [,m,o]=process.argv;f.writeFileSync(o,f.readFileSync("orig.html","utf8").replace("</body>",()=>"<script>"+f.readFileSync("tools/tour.js","utf8").replace("__MODE__",m)+"</script></body>"))' "$m" "$HTML"
  lim 60 xcrun simctl terminate "$SIM" "$ID" 2> /dev/null || true
  note "$m install"; lim 90 xcrun simctl install "$SIM" "$APP" || note "$m INSTALL FAILED $?"
  note "$m launch"; xcrun simctl launch --console-pty "$SIM" "$ID" > "$m.log" 2>&1 < /dev/null &
  for s in "$@"; do
    sleep "$s"; n=$((n+1))
    if lim 30 xcrun simctl io "$SIM" screenshot "$m$n.png" > /dev/null 2>&1 < /dev/null; then
      sips -Z 1000 -s format jpeg -s formatOptions 55 "$m$n.png" --out "$m$n.jpg" > /dev/null
      note "picture $m$n"; echo "@@BEGIN $m$n.jpg"; base64 -b 4000 -i "$m$n.jpg"; echo "@@END $m$n.jpg"
    else note "PICTURE FAILED $m$n"; fi
  done
  pgrep -fl 'App.app/App' | head -3 || note "$m app not running"
  LC_ALL=C grep -aE 'TOUR|AdMob|ERROR|rror|❌' "$m.log" | LC_ALL=C cut -c1-260 | head -40 | sed "s/^/[$m] /" || true
}
note booted
tour ad 10 12 8 8
tour mid 10 8 14 12
tour fresh 8 16 14 12
note done
