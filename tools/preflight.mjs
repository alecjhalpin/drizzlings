// Stops a release that still contains test values. Usage: npm run preflight
import { readFileSync, existsSync } from 'node:fs';
const cfg = readFileSync('src/config.ts', 'utf8');
const plist = readFileSync('ios/App/App/Info.plist', 'utf8');
const TEST = 'ca-app-pub-3940256099942544';
const checks = [
  [!cfg.includes('example.com'), 'src/config.ts: LINKS still point at example.com'],
  [!/testing:\s*true/.test(cfg), 'src/config.ts: ADS.testing is still true'],
  [!cfg.includes(TEST), "src/config.ts: ADS still uses Google's test ad units"],
  [!plist.includes(TEST), "ios/App/App/Info.plist: GADApplicationIdentifier is still Google's test app id"],
  [!readFileSync('store/privacy.html', 'utf8').includes('[YOUR'), 'store/privacy.html: fill in your name and contact email'],
  [existsSync('ios/App/App/PrivacyInfo.xcprivacy'), 'privacy manifest is missing'],
];
const bad = checks.filter(([ok]) => !ok);
bad.forEach(([, m]) => console.error('✗', m));
if (bad.length) process.exit(1);
console.log('Ready to release.');
