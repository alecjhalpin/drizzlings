import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
import { ECONOMY, PRODUCTS } from '../config.ts';
import type { BoosterId, Grant, ProductKey } from '../config.ts';

export interface SaveData {
  v: 1;
  level: number;
  gems: number;
  boosters: Record<BoosterId, number>;
  unlocked: BoosterId[];
  noAds: boolean;
  owned: string[];
  streak: number;
  barrel: number;
  daily: { last: string; streak: number; done: number[] };
  gift: { last: string; day: number };
  adGems: { day: string; n: number };
  freeBooster: string;
  settings: { sound: boolean; music: boolean; haptics: boolean; marks: boolean };
  seen: string[];
  stats: { wins: number; losses: number; continues: number };
  /** StoreKit transactions already granted, so a replayed one can never pay out twice. */
  ledger: string[];
}

const KEY = 'drizzlings.save';
export const fresh = (): SaveData => ({
  v: 1, level: 1, gems: ECONOMY.startGems, boosters: { spot: 0, pluck: 0, rainbow: 0 }, unlocked: [],
  noAds: false, owned: [], streak: 0, barrel: 0, daily: { last: '', streak: 0, done: [] },
  gift: { last: '', day: 0 }, adGems: { day: '', n: 0 }, freeBooster: '',
  settings: { sound: true, music: true, haptics: true, marks: false }, seen: [],
  stats: { wins: 0, losses: 0, continues: 0 }, ledger: [],
});

/** Fills in anything an older save is missing, without trusting its shape. */
export function migrate(raw: unknown): SaveData {
  const base = fresh();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<SaveData>;
  const out = { ...base, ...r } as SaveData;
  out.boosters = { ...base.boosters, ...r.boosters };
  out.settings = { ...base.settings, ...r.settings };
  out.daily = { ...base.daily, ...r.daily };
  out.gift = { ...base.gift, ...r.gift };
  out.adGems = { ...base.adGems, ...r.adGems };
  out.stats = { ...base.stats, ...r.stats };
  for (const k of ['level', 'gems', 'streak', 'barrel'] as const) if (!Number.isFinite(out[k]) || out[k] < 0) out[k] = base[k];
  out.level = Math.max(1, Math.floor(out.level));
  for (const k of ['unlocked', 'owned', 'seen', 'ledger'] as const) if (!Array.isArray(out[k])) (out[k] as string[]) = [];
  return out;
}

export const save: SaveData = fresh();
const listeners = new Set<() => void>();
export const onSave = (f: () => void): void => { listeners.add(f); };

export async function loadSave(): Promise<void> {
  let text: string | null = null;
  try {
    text = Capacitor.isNativePlatform() ? (await Preferences.get({ key: KEY })).value : localStorage.getItem(KEY);
  } catch { /* storage blocked: play without saving */ }
  try { Object.assign(save, migrate(text ? JSON.parse(text) : null)); } catch { Object.assign(save, fresh()); }
}

let writing: Promise<void> = Promise.resolve();
/** Writes are queued so the newest state always lands last. Await it before finishing a purchase. */
export function persist(): Promise<void> {
  const text = JSON.stringify(save);
  listeners.forEach((f) => f());
  const write = async (): Promise<void> => {
    if (Capacitor.isNativePlatform()) await Preferences.set({ key: KEY, value: text });
    else try { localStorage.setItem(KEY, text); } catch { /* private mode */ }
  };
  const p = writing.then(write);
  writing = p.catch(() => {});
  return p;
}

export function applyGrant(g: Grant): number {
  let gems = g.gems ?? 0;
  if (g.barrel) { gems += save.barrel; save.barrel = 0; }
  save.gems += gems;
  for (const [k, n] of Object.entries(g.boosters ?? {})) save.boosters[k as BoosterId] += n ?? 0;
  if (g.noAds) save.noAds = true;
  return gems;
}

export const keyForProduct = (id: string): ProductKey | undefined =>
  (Object.keys(PRODUCTS) as ProductKey[]).find((k) => PRODUCTS[k].id === id);

/**
 * Grants a StoreKit transaction exactly once and saves before returning.
 * Returns false when it was already granted (crash recovery, duplicate callbacks).
 */
export async function grantTransaction(productId: string, transactionId: string): Promise<boolean> {
  const key = keyForProduct(productId);
  if (!key || !transactionId || save.ledger.includes(transactionId)) return false;
  save.ledger.push(transactionId);
  if (save.ledger.length > 400) save.ledger.splice(0, save.ledger.length - 400);
  applyGrant(PRODUCTS[key].grant);
  if ('once' in PRODUCTS[key] && !save.owned.includes(productId)) save.owned.push(productId);
  await persist();
  return true;
}

export const today = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayNumber = (d = new Date()): number => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
export const once = (key: string): boolean => {
  if (save.seen.includes(key)) return false;
  save.seen.push(key);
  void persist();
  return true;
};
