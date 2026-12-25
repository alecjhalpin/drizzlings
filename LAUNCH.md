# Launch checklist

## 1. Accounts (start today, approval can take days)

1. Join the Apple Developer Program at developer.apple.com ($99 a year).
2. In App Store Connect, open **Business** and complete the **Paid Apps Agreement**, tax and bank forms. Until this is active, no purchase will load in the app, not even in testing.
3. Apply for the **App Store Small Business Program**. It cuts Apple's commission from 30% to 15%.
4. Create a Google AdMob account.

## 2. App Store Connect

1. Register the bundle ID `com.drizzlings.game`. If it is taken, pick your own and change it in `capacitor.config.json` and `ios/App/App.xcodeproj`.
2. Create the app record. This is where you learn for certain whether the name is free.
3. Create the nine purchases in `store/listing.md` with exactly those product IDs. Attach them to version 1.0 when you submit.

## 3. Fill in the blanks

1. In AdMob, add an iOS app with one **interstitial** and one **rewarded** unit. Under Privacy & messaging, publish the European consent message and the IDFA message.
2. Put the two unit IDs in `src/config.ts` and set `testing: false`. Put the AdMob **app** ID in `ios/App/App/Info.plist` as `GADApplicationIdentifier`.
3. Fill in the names and email in `store/privacy.html` and `store/support.html`, host both (GitHub Pages is free, but on a free account only from a public repository, so use a separate small public one if the game's is private) and put their addresses in `src/config.ts`.
4. Run `npm run preflight`. It lists anything still missing.

## 4. Build

**With a Mac:** install Xcode and Node 24, run `npm install`, then `npm run ios`. Choose your team under Signing, pick an iPhone and press Run. The project includes a StoreKit test file meant to make test purchases work in the simulator before anything exists in App Store Connect. That part has not been tried yet.

**Without a Mac:** push the project to GitHub. The included workflow compiles it on Apple hardware and opens it in a simulator, on every push while the repository is public. Once it is private, Mac time counts against your free monthly minutes, so the Mac part only runs when you start it from the Actions tab. To upload to TestFlight, add four repository secrets, then run the Build workflow with **upload** ticked:

| Secret | Where it comes from |
|---|---|
| `APPLE_TEAM_ID` | developer.apple.com, Membership |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | App Store Connect, Users and Access, Integrations: create a key with the Admin role. `ASC_KEY_P8` is the full text of the downloaded file |

## 5. Test on a real iPhone through TestFlight

- [ ] Buy each product with a sandbox account
- [ ] Buy gems, force-quit during the payment sheet, reopen: gems arrive once
- [ ] Buy No Ads, delete the app, reinstall, Restore purchases
- [ ] Decline tracking: ads and rewards still work
- [ ] Aeroplane mode: the game plays, the shop shows no broken buttons
- [ ] Lose a level and try all three ways to continue
- [ ] Sound with the silent switch on and off, and after a phone call

## 6. After release: what to watch

Release in one or two smaller English-speaking countries first (New Zealand and Ireland are common choices) and fix what the numbers show before going wide.

| Signal | If it is weak |
|---|---|
| Day 1 retention (about 27% is the average across games; top quarter is just above 30%) | Work on levels 1 to 15 |
| Players leaving at one level | Raise its target win rate in `tools/build-levels.mjs` |
| Few continues | Hard levels may be failing too early to feel close |
| One-star reviews about ads | Raise `secondsBetween` in `src/config.ts` |

## Money, honestly

- Most new games earn very little. Nothing in this project changes that on its own.
- Do not buy ads at first. AppsFlyer puts a US iPhone puzzle install at **$9.48**. A new game will not earn that back per player.
- What is realistic for one person: short vertical videos of pictures filling in, the share button, search traffic, and Apple's featuring form (App Store Connect, Featuring Nominations).
- If retention beats the numbers above, that is the moment to talk to publishers such as Voodoo, Supersonic or Rollic, who pay for the marketing.
