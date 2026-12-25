import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases';
import { AdMob, AdmobConsentStatus, InterstitialAdPluginEvents, RewardAdPluginEvents } from '@capacitor-community/admob';
import { InAppReview } from '@capacitor-community/in-app-review';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { ADS, PRODUCTS } from '../config.ts';
import type { ProductKey } from '../config.ts';
import { grantTransaction, keyForProduct, persist, save } from './save.ts';

export const native = Capacitor.isNativePlatform();

export const buzz = {
  tap(): void { if (native && save.settings.haptics) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); },
  thud(): void { if (native && save.settings.haptics) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {}); },
  good(): void { if (native && save.settings.haptics) void Haptics.notification({ type: NotificationType.Success }).catch(() => {}); },
  bad(): void { if (native && save.settings.haptics) void Haptics.notification({ type: NotificationType.Error }).catch(() => {}); },
};

/* ---------------------------------- Store --------------------------------- */

export type BuyResult = 'ok' | 'cancelled' | 'pending' | 'failed';
const prices = new Map<string, string>();
let storeReady = false;
let onLateGrant: (key: ProductKey) => void = () => {};
/** Supplied by the UI in browser builds, where there is no App Store. */
let demoConfirm: (key: ProductKey) => Promise<boolean> = async () => false;
let demoAd: (rewarded: boolean) => Promise<boolean> = async () => false;
export const setDemo = (buy: typeof demoConfirm, ad: typeof demoAd): void => { demoConfirm = buy; demoAd = ad; };

export const store = {
  price: (key: ProductKey): string => prices.get(PRODUCTS[key].id) ?? (native ? '' : PRODUCTS[key].price),
  available: (key: ProductKey): boolean => !native || prices.has(PRODUCTS[key].id),

  async init(late: typeof onLateGrant): Promise<void> {
    onLateGrant = late;
    if (!native || storeReady) return;
    storeReady = true;
    try {
      // Fires for Ask to Buy approvals, purchases on another device and interrupted purchases.
      await NativePurchases.addListener('transactionUpdated', (t) => { void settle(t.productIdentifier, t.transactionId, true); });
      const { transactions } = await NativePurchases.getUnfinishedTransactions();
      for (const t of transactions) await settle(t.productIdentifier, t.transactionId, true);
    } catch (e) { console.warn('store recovery', e); }
    await this.refresh();
  },

  async refresh(): Promise<void> {
    if (!native) return;
    try {
      const { products } = await NativePurchases.getProducts({
        productIdentifiers: Object.values(PRODUCTS).map((p) => p.id), productType: PURCHASE_TYPE.INAPP,
      });
      for (const p of products) prices.set(p.identifier, p.priceString);
    } catch (e) { console.warn('store products', e); }
  },

  async buy(key: ProductKey): Promise<BuyResult> {
    const id = PRODUCTS[key].id;
    if (!native) {
      if (!(await demoConfirm(key))) return 'cancelled';
      await grantTransaction(id, `demo-${Date.now()}`);
      return 'ok';
    }
    try {
      const t = await NativePurchases.purchaseProduct({ productIdentifier: id, productType: PURCHASE_TYPE.INAPP, autoAcknowledgePurchases: false });
      if (!t?.transactionId) return 'failed';
      await settle(id, t.transactionId, false);
      return 'ok';
    } catch (e) {
      const m = String((e as Error)?.message ?? e).toLowerCase();
      if (m.includes('cancel')) return 'cancelled';
      if (m.includes('pending') || m.includes('defer')) return 'pending';
      console.warn('purchase', e);
      return 'failed';
    }
  },

  /** Apple requires a visible restore button. Restores non-consumables (No Ads). */
  async restore(): Promise<number> {
    if (!native) return save.owned.length;
    await NativePurchases.restorePurchases();
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP, onlyCurrentEntitlements: true });
    let n = 0;
    for (const p of purchases) {
      const key = keyForProduct(p.productIdentifier);
      if (key !== 'noads' && key !== 'noadsplus') continue;
      save.noAds = true;
      if (!save.owned.includes(p.productIdentifier)) save.owned.push(p.productIdentifier);
      n++;
    }
    await persist();
    return n;
  },
};

/** Order matters: grant, save to disk, and only then tell Apple the purchase was delivered. */
async function settle(productId: string, transactionId: string, late: boolean): Promise<void> {
  const granted = await grantTransaction(productId, transactionId);
  await NativePurchases.finishTransaction({ transactionId }).catch((e) => console.warn('finish', e));
  const key = keyForProduct(productId);
  if (granted && late && key) onLateGrant(key);
}

/* ----------------------------------- Ads ---------------------------------- */

let adsStarted: Promise<boolean> | null = null;
let interstitialReady = false;
let rewardedReady = false;
let lastAd = Date.now();
let winsSinceAd = 0;
let pauseAudio: (on: boolean) => void = () => {};

/** Consent first, then tracking permission, then ads: the order Google and Apple require. */
async function startAds(): Promise<boolean> {
  try {
    let info = await AdMob.requestConsentInfo();
    if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) info = await AdMob.showConsentForm();
    if (info.canRequestAds === false) { adsStarted = null; return false; }
    const { status } = await AdMob.trackingAuthorizationStatus();
    if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
    await AdMob.initialize({ initializeForTesting: ADS.testing });
    void loadInterstitial();
    void loadRewarded();
    return true;
  } catch (e) {
    console.warn('ads', e);
    adsStarted = null;
    return false;
  }
}
async function loadInterstitial(): Promise<void> {
  if (save.noAds) return;
  try { await AdMob.prepareInterstitial({ adId: ADS.interstitial, isTesting: ADS.testing }); interstitialReady = true; } catch { interstitialReady = false; }
}
async function loadRewarded(): Promise<boolean> {
  try { await AdMob.prepareRewardVideoAd({ adId: ADS.rewarded, isTesting: ADS.testing }); rewardedReady = true; } catch { rewardedReady = false; }
  return rewardedReady;
}

export const ads = {
  onPause: (f: typeof pauseAudio): void => { pauseAudio = f; },
  start: (): void => { if (native) adsStarted ??= startAds(); },
  noteWin: (): void => { winsSinceAd++; },
  privacyOptions: (): Promise<void> => AdMob.showPrivacyOptionsForm(),

  due(level: number, now = Date.now()): boolean {
    return !save.noAds && level >= ADS.firstLevel && winsSinceAd >= ADS.winsBetween && now - lastAd >= ADS.secondsBetween * 1000;
  },

  async maybeInterstitial(level: number): Promise<boolean> {
    if (!this.due(level)) return false;
    if (native && !interstitialReady) { void loadInterstitial(); return false; }
    winsSinceAd = 0;
    lastAd = Date.now();
    if (!native) { await demoAd(false); lastAd = Date.now(); return true; }
    interstitialReady = false;
    pauseAudio(true);
    await new Promise<void>((resolve) => {
      const subs = [InterstitialAdPluginEvents.Dismissed, InterstitialAdPluginEvents.FailedToShow]
        .map((e) => AdMob.addListener(e as InterstitialAdPluginEvents.Dismissed, () => finish()));
      const finish = (): void => { subs.forEach((s) => void s.then((h) => h.remove())); resolve(); };
      AdMob.showInterstitial().catch(finish);
    });
    pauseAudio(false);
    lastAd = Date.now();
    void loadInterstitial();
    return true;
  },

  /** Resolves true only if the reward was actually earned. */
  async rewarded(): Promise<boolean> {
    if (!native) return demoAd(true);
    this.start();
    if (!(await adsStarted)) return false;
    if (!rewardedReady && !(await loadRewarded())) return false;
    rewardedReady = false;
    let earned = false;
    pauseAudio(true);
    await new Promise<void>((resolve) => {
      const won = AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { earned = true; });
      const ends = [RewardAdPluginEvents.Dismissed, RewardAdPluginEvents.FailedToShow]
        .map((e) => AdMob.addListener(e as RewardAdPluginEvents.Dismissed, () => finish()));
      const finish = (): void => { [won, ...ends].forEach((s) => void s.then((h) => h.remove())); resolve(); };
      AdMob.showRewardVideoAd().catch(finish);
    });
    pauseAudio(false);
    lastAd = Date.now();
    void loadRewarded();
    return earned;
  },
};

export const askForReview = (): void => { if (native) void InAppReview.requestReview().catch(() => {}); };

export async function sharePicture(canvas: HTMLCanvasElement, name: string): Promise<void> {
  if (!native) return;
  const data = canvas.toDataURL('image/png').split(',')[1];
  const { uri } = await Filesystem.writeFile({ path: 'drizzlings-picture.png', data, directory: Directory.Cache });
  await Share.share({ title: 'Drizzlings', text: `I made "${name}" in Drizzlings`, files: [uri] }).catch(() => {});
}
