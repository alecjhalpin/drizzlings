# Drizzlings

A free-to-play iPhone puzzle game. Clouds rain coloured beads to build pixel pictures from the bottom up.

```
npm install          # Node 24 or newer
npm run dev          # play at http://localhost:5173
npm run typecheck && npm test
npm run build && npm run test:e2e   # needs Playwright
npm run ios          # opens Xcode (Mac)
npm run preflight    # lists test values still in place before release
```

To ship it, follow [LAUNCH.md](LAUNCH.md). Store text, icon, screenshots and the privacy policy are in `store/`.

| Path | What it is |
|---|---|
| `src/config.ts` | Prices, products, ad rules, rewards: the file to tune |
| `src/core/` | Rules, level generator and simulated players. No graphics |
| `src/game/` | Drawing, interface, sound, saves, StoreKit and AdMob |
| `src/data/levels.json` | 240 levels and 55 daily pictures, generated |
| `tools/build-levels.mjs` | Regenerates levels to a target difficulty (`npm run levels`) |
| `ios/` | The Xcode project |

## How levels are made

The generator plays each picture forwards and records which clouds it needed, so a winning order always exists. A simulated casual player then attempts each candidate up to 200 times, and the candidate closest to the target win rate is kept: about 78% on normal levels, 51% on hard and 31% on very hard. Those rates describe the simulation. Real players will differ, so adjust after launch.
