import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

/** Loads the real save + store modules with a fake StoreKit so purchase edge cases can be forced. */
async function load(fake) {
  globalThis.__fake = fake;
  const stub = { name: 'stub', setup(b) {
    b.onResolve({ filter: /^@cap/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `
      const f = globalThis.__fake; const noop = async () => ({});
      const any = new Proxy({}, { get: (_, k) => f[k] ?? noop });
      export const Capacitor = { isNativePlatform: () => true };
      export const Preferences = { get: async () => ({ value: f.disk ?? null }), set: async ({ value }) => { f.log?.push('save'); f.disk = value; } };
      export const NativePurchases = any; export const AdMob = any; export const Haptics = any; export const InAppReview = any; export const Share = any; export const Filesystem = any;
      export const PURCHASE_TYPE = { INAPP: 'inapp' }, ImpactStyle = {}, NotificationType = {}, Directory = {}, AdmobConsentStatus = { REQUIRED: 'REQUIRED' };
      export const InterstitialAdPluginEvents = {}, RewardAdPluginEvents = {};` }));
  } };
  const r = await build({ stdin: { contents: "export * from './src/game/save.ts'; export { store, ads } from './src/game/platform.ts';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', plugins: [stub] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text + `\n//${Math.random()}`).toString('base64')}`);
}
const tx = (id, productIdentifier) => ({ transactionId: id, productIdentifier });
const base = () => ({ log: [], getUnfinishedTransactions: async () => ({ transactions: [] }), getProducts: async () => ({ products: [] }), addListener: async () => ({ remove() {} }) });

test('purchase is saved to disk before Apple is told it was delivered', async () => {
  const f = { ...base(), purchaseProduct: async (o) => { assert.equal(o.autoAcknowledgePurchases, false); return tx('t1', o.productIdentifier); } };
  f.finishTransaction = async () => { f.log.push('finish'); };
  const m = await load(f);
  await m.loadSave();
  const before = m.save.gems;
  assert.equal(await m.store.buy('gems2'), 'ok');
  assert.equal(m.save.gems, before + 5000);
  assert.deepEqual(f.log, ['save', 'finish']);
  assert.equal(JSON.parse(f.disk).gems, before + 5000);
});

test('a transaction delivered twice pays out once, even after a restart', async () => {
  const f = { ...base(), finishTransaction: async () => {}, purchaseProduct: async (o) => tx('same', o.productIdentifier) };
  let m = await load(f);
  await m.loadSave();
  await m.store.buy('gems1');
  const gems = m.save.gems;
  f.getUnfinishedTransactions = async () => ({ transactions: [tx('same', 'drizzlings.gems_1000')] });
  m = await load(f);
  await m.loadSave();
  await m.store.init(() => assert.fail('should not grant again'));
  assert.equal(m.save.gems, gems);
});

test('purchase interrupted by a crash is delivered on next launch', async () => {
  const f = { ...base(), getUnfinishedTransactions: async () => ({ transactions: [tx('late', 'drizzlings.noads_plus')] }) };
  const done = [];
  f.finishTransaction = async (o) => { done.push(o.transactionId); };
  const m = await load(f);
  await m.loadSave();
  const late = [];
  await m.store.init((k) => late.push(k));
  assert.equal(m.save.noAds, true);
  assert.equal(m.save.gems, 3600);
  assert.deepEqual(late, ['noadsplus']);
  assert.deepEqual(done, ['late']);
});

test('cancelled, pending and failed purchases grant nothing', async () => {
  for (const [msg, want] of [['User cancelled', 'cancelled'], ['Transaction pending', 'pending'], ['Network down', 'failed']]) {
    const m = await load({ ...base(), purchaseProduct: async () => { throw new Error(msg); } });
    await m.loadSave();
    assert.equal(await m.store.buy('gems4'), want);
    assert.equal(m.save.gems, 600);
  }
});

test('restore brings back No Ads but never re-grants gems', async () => {
  const m = await load({ ...base(), restorePurchases: async () => {}, getPurchases: async () => ({ purchases: [tx('a', 'drizzlings.noads_plus'), tx('b', 'drizzlings.gems_25000')] }) });
  await m.loadSave();
  assert.equal(await m.store.restore(), 1);
  assert.equal(m.save.noAds, true);
  assert.equal(m.save.gems, 600);
});

test('damaged or old saves are repaired', async () => {
  const m = await load(base());
  assert.equal(m.migrate(null).level, 1);
  assert.equal(m.migrate({ level: 'x', gems: -5 }).level, 1);
  assert.equal(m.migrate({ level: 7, gems: -5 }).gems, 600);
  assert.equal(m.migrate({ level: 7, boosters: { spot: 4 } }).boosters.rainbow, 0);
  assert.deepEqual(m.migrate({ ledger: 'bad' }).ledger, []);
});

test('interstitial rules: level, wins, time and No Ads are all respected', async () => {
  const m = await load(base());
  await m.loadSave();
  const later = Date.now() + 1e6;
  assert.equal(m.ads.due(20, later), false, 'needs wins');
  m.ads.noteWin(); m.ads.noteWin();
  assert.equal(m.ads.due(20, later), true);
  assert.equal(m.ads.due(7, later), false, 'too early in the game');
  assert.equal(m.ads.due(20, Date.now()), false, 'too soon');
  m.save.noAds = true;
  assert.equal(m.ads.due(20, later), false);
});

test('every product in code exists in the StoreKit file at the same price', { skip: !process.env.IOS && !exists() }, () => {
  const kit = JSON.parse(readFileSync('ios/App/App/Products.storekit'));
  const src = readFileSync('src/config.ts', 'utf8');
  const code = [...src.matchAll(/id: '(drizzlings\.[a-z_0-9]+)'.*?price: '\$([\d.]+)'/g)].map((m) => [m[1], m[2]]).sort();
  assert.equal(code.length, 9);
  assert.deepEqual(kit.products.map((p) => [p.productID, p.displayPrice]).sort(), code);
});
function exists() { try { readFileSync('ios/App/App/Products.storekit'); return true; } catch { return false; } }
