/**
 * Everything you are likely to tune or must fill in before release lives here.
 * `npm run preflight` fails while any test value is still in place.
 */
export const LINKS = {
  privacy: 'https://example.com/drizzlings/privacy.html',
  terms: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  support: 'https://example.com/drizzlings/support.html',
};

/** Google's public TEST ad units. Swap for your own AdMob units before release. */
export const ADS = {
  testing: true,
  interstitial: 'ca-app-pub-3940256099942544/4411468910',
  rewarded: 'ca-app-pub-3940256099942544/1712485313',
  /** Interstitials: only after a win, never during play, never after a loss. */
  firstLevel: 8,
  winsBetween: 2,
  secondsBetween: 120,
  freeGemsPerDay: 3,
};

export type BoosterId = 'spot' | 'pluck' | 'rainbow';
export interface Grant { gems?: number; boosters?: Partial<Record<BoosterId, number>>; noAds?: boolean; barrel?: boolean }
export interface ProductDef { id: string; title: string; note: string; price: string; grant: Grant; once?: boolean }

/** `price` is only shown where StoreKit is unavailable; the app always displays Apple's localised price. */
export const PRODUCTS = {
  noads: { id: 'drizzlings.noads', title: 'No Ads', note: 'Removes every ad between levels, for good', price: '$5.99', grant: { noAds: true }, once: true },
  noadsplus: { id: 'drizzlings.noads_plus', title: 'No Ads Bundle', note: 'No ads for good, 3,000 gems and 5 of each booster', price: '$9.99', grant: { noAds: true, gems: 3000, boosters: { spot: 5, pluck: 5, rainbow: 5 } }, once: true },
  starter: { id: 'drizzlings.starter', title: 'Starter Pack', note: '1,500 gems and 3 of each booster. One per player', price: '$1.99', grant: { gems: 1500, boosters: { spot: 3, pluck: 3, rainbow: 3 } }, once: true },
  rescue: { id: 'drizzlings.rescue', title: 'Rescue Pack', note: 'Keep going now, plus 2,000 gems and 2 of each booster', price: '$4.99', grant: { gems: 2000, boosters: { spot: 2, pluck: 2, rainbow: 2 } } },
  barrel: { id: 'drizzlings.barrel', title: 'Rain Barrel', note: 'Open it to collect every gem inside', price: '$3.99', grant: { barrel: true } },
  gems1: { id: 'drizzlings.gems_1000', title: '1,000 gems', note: '', price: '$1.99', grant: { gems: 1000 } },
  gems2: { id: 'drizzlings.gems_5000', title: '5,000 gems', note: '', price: '$7.99', grant: { gems: 5000 } },
  gems3: { id: 'drizzlings.gems_10000', title: '10,000 gems', note: '', price: '$14.99', grant: { gems: 10000 } },
  gems4: { id: 'drizzlings.gems_25000', title: '25,000 gems', note: '', price: '$29.99', grant: { gems: 25000 } },
} satisfies Record<string, ProductDef>;
export type ProductKey = keyof typeof PRODUCTS;

export const ECONOMY = {
  startGems: 600,
  winGems: [30, 60, 120],
  /** Extra gems per consecutive first-try win, up to five. */
  streakGems: 5,
  streakMax: 5,
  continueCost: [500, 800, 1200],
  chapterGems: 300,
  dailyGems: 150,
  adGems: 50,
  barrelPerWin: 60,
  barrelMin: 1000,
  barrelMax: 3000,
  gift: [
    { gems: 50 }, { boosters: { pluck: 1 } }, { gems: 100 }, { boosters: { spot: 1 } },
    { gems: 150 }, { boosters: { rainbow: 1 } }, { gems: 300, boosters: { spot: 1, pluck: 1, rainbow: 1 } },
  ] as Grant[],
};

export const BOOSTERS: Record<BoosterId, { name: string; text: string; cost: number; unlock: number }> = {
  spot: { name: 'Extra perch', text: 'Adds one more resting place for this level.', cost: 350, unlock: 6 },
  pluck: { name: 'Pick a cloud', text: 'Send any waiting cloud, even one stuck in line.', cost: 250, unlock: 9 },
  rainbow: { name: 'Rainbow', text: 'Fills the next two beads in every column, whatever their colour.', cost: 450, unlock: 14 },
};

export const UNLOCK = { gift: 4, daily: 8, starter: 10, noAdsOffer: 9, mystery: 13, links: 22, ice: 36 };
