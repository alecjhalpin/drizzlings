#!/bin/bash
set -euo pipefail
APP=build/Build/Products/Debug-iphonesimulator/App.app ID=com.drizzlings.game
SIM=$(xcrun simctl list devices available -j | node -e 'const l=Object.entries(JSON.parse(require("fs").readFileSync(0)).devices).filter(([o])=>o.includes("iOS")).flatMap(([,d])=>d);console.log((l.filter(d=>/iPhone .*Pro$/.test(d.name)).pop()||l.filter(d=>/iPhone/.test(d.name)).pop()).udid)')
xcrun simctl bootstatus "$SIM" -b > /dev/null
HTML=$(find "$APP" -name index.html -path '*public*' | head -1); cp "$HTML" orig.html
tour() { # mode, then the seconds to wait before each picture
  local m=$1; shift
  node -e 'const f=require("fs");const [,m,o]=process.argv;f.writeFileSync(o,f.readFileSync("orig.html","utf8").replace("</body>",()=>"<script>"+f.readFileSync("tools/tour.js","utf8").replace("__MODE__",m)+"</script></body>"))' "$m" "$HTML"
  xcrun simctl install "$SIM" "$APP"
  xcrun simctl launch --console-pty --terminate-running-process "$SIM" "$ID" > "$m.log" 2>&1 &
  local n=0
  for s in "$@"; do sleep "$s"; n=$((n+1)); xcrun simctl io "$SIM" screenshot "$m$n.png" 2> /dev/null; sips -Z 1000 -s format jpeg -s formatOptions 55 "$m$n.png" --out "$m$n.jpg" > /dev/null; done
  LC_ALL=C grep -aE 'TOUR|AdMob|ERROR|rror|❌|Preferences set|Haptics' "$m.log" | LC_ALL=C cut -c1-220 | LC_ALL=C awk '!seen[$0]++' | head -70 | sed "s/^/[$m] /" || true
}
tour fresh 14 8 10 14 12
tour mid 12 8 8 12 12
tour ad 8 14 6
for f in *.jpg; do echo "@@BEGIN $f"; base64 -b 4000 -i "$f"; echo "@@END $f"; done
