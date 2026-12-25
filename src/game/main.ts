import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import raw from '../data/levels.json';
import type { LevelDef } from '../core/level.ts';
import type { SimEvent } from '../core/sim.ts';
import { ADS, BOOSTERS, ECONOMY, LINKS, PRODUCTS, UNLOCK } from '../config.ts';
import type { BoosterId, Grant, ProductKey } from '../config.ts';
import { GameView } from './view.ts';
import { drawPicture, INK, makeCanvas, SKIES, thumb } from './draw.ts';
import { icon } from './icons.ts';
import { holdAudio, sfx, unlockAudio } from './audio.ts';
import { ads, askForReview, native, setDemo, sharePicture, store } from './platform.ts';
import { applyGrant, dayNumber, loadSave, once, onSave, persist, save, today } from './save.ts';
import { $, bind, closeSheet, closeX, cover, demoAd, dismiss, fmt, hero, sheet, sheetOpen, show, toast } from './ui.ts';

const data = raw as unknown as { chapters: { name: string; sky: string }[]; levels: LevelDef[]; daily: LevelDef[] };
const TOTAL = data.levels.length;
const PER = 12;
/** After the last level the harder pictures come round again in a new order. */
const levelIndex = (n: number): number => (n <= TOTAL ? n - 1 : 60 + ((n * 73) % (TOTAL - 60)));
const levelFor = (n: number): LevelDef => data.levels[levelIndex(n)];
const chapterOf = (n: number): number => Math.floor(levelIndex(n) / PER);
const HARD = ['', 'Hard level', 'Very hard level'];
const MIT = `MIT License. Copyright (c) Microsoft Corporation. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const BOOST_IDS = Object.keys(BOOSTERS) as BoosterId[];

interface Run { n: number; daily: number; continues: number; adUsed: boolean; firstTry: boolean; moved: boolean; spotUsed: number }
let run: Run | null = null;
let retry = false;
let coachStep = '';

const home = $('#home'), hud = $('#hud'), coach = $('#coach'), bar = $('#boosters'), app = $('#app');

const view = new GameView($('#stage') as HTMLCanvasElement, {
  won: () => { void onWin(); },
  lost: () => onLost(),
  event: onEvent,
  refused: (r) => {
    if (r === 'sky-full') toast('The sky is full. Give it a moment.', 1300);
    else if (r === 'ice') toast('Frozen! Each launch thaws it by one.', 1700);
    else if (r === 'link') toast('Tied together: both need to be at the front.', 1900);
  },
  plucked: () => { save.boosters.pluck--; void persist(); drawBoosters(); hint(''); },
  progress: (p) => { const i = $('#hud .meter i'); if (i) i.style.width = `${p * 100}%`; },
});

/* ------------------------------- shared bits ------------------------------ */

const gemsPill = (act = 'shop'): string =>
  `<button class="gems" data-act="${act}" aria-label="Gems, open shop">${icon.gem}<b data-gems>${fmt(save.gems)}</b><i>${icon.plus}</i></button>`;
onSave(() => document.querySelectorAll('[data-gems]').forEach((e) => { e.textContent = fmt(save.gems); }));

const gem = `<span class="gem">${icon.gem}</span>`;
/** Placeholder addresses stay hidden in the browser demo; preflight blocks them from a release. */
const outLink = (href: string, text: string): string => (!native && href.includes('example.com') ? '' : `<a class="link" href="${href}">${text}</a>`);
const plural = (n: number, w: string): string => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;
function describe(g: Grant): string {
  const out = g.gems ? [`<span class="chip">${icon.gem}${fmt(g.gems)}</span>`] : [];
  for (const id of BOOST_IDS) if (g.boosters?.[id]) out.push(`<span class="chip">${icon[id]}${g.boosters[id]}</span>`);
  if (g.noAds) out.push(`<span class="chip">${icon.noads}No ads</span>`);
  return out.join('');
}
function spend(n: number): boolean {
  if (save.gems < n) return false;
  save.gems -= n;
  void persist();
  return true;
}

/* ---------------------------------- home ---------------------------------- */

function goHome(): void {
  run = null;
  retry = false;
  const c = chapterOf(save.level);
  view.attract(data.chapters[c].sky);
  document.body.style.background = SKIES[data.chapters[c].sky][0];
  show(hud, false); show(bar, false); show(home, true); hint('');
  drawHome();
  if (save.level >= UNLOCK.gift && save.gift.last !== today() && !sheetOpen()) openGift();
  else if (save.level >= UNLOCK.starter && !save.owned.includes(PRODUCTS.starter.id) && store.available('starter') && once('starter-offer')) openStarter();
}

function drawHome(): void {
  const c = chapterOf(save.level);
  const at = levelIndex(save.level) % PER;
  const remix = save.level > TOTAL;
  const dailyReady = save.level >= UNLOCK.daily && save.daily.last !== today();
  const giftReady = save.level >= UNLOCK.gift && save.gift.last !== today();
  const perks: string[] = [];
  if (save.barrel > 0 && save.level > 4) perks.push(`<button class="perk" data-act="barrel">${icon.barrel}<span style="flex:1">Rain barrel<small>${fmt(save.barrel)} of ${fmt(ECONOMY.barrelMax)}</small></span></button>`);
  if (!save.noAds && save.level >= UNLOCK.noAdsOffer) perks.push(`<button class="perk" data-act="noads">${icon.noads}<span>No ads<small>${store.price('noads')}</small></span></button>`);
  home.innerHTML = `
    <div class="bar"><button class="icon" data-act="settings" aria-label="Settings">${icon.gear}</button>${gemsPill()}</div>
    <div class="logo"><h1>Drizzlings</h1></div>
    <section class="board"><header><h2>${data.chapters[c].name}</h2><span>${remix ? 'Encore' : `${at} of ${PER}`}</span></header><div class="pics"></div></section>
    ${perks.length ? `<div class="perks">${perks.join('')}</div>` : ''}
    <button class="btn sun" id="play" data-act="play">Play<small>Level ${save.level}${levelFor(save.level).d ? `, ${HARD[levelFor(save.level).d].toLowerCase().replace(' level', '')}` : ''}</small></button>
    <nav class="tabs">
      <button class="tab" data-act="album">${icon.album}Album</button>
      <button class="tab${save.level < UNLOCK.daily ? ' off' : ''}" data-act="daily">${icon.daily}Daily${dailyReady ? '<span class="dot">!</span>' : ''}</button>
      <button class="tab${save.level < UNLOCK.gift ? ' off' : ''}" data-act="gift">${icon.gift}Gift${giftReady ? '<span class="dot">!</span>' : ''}</button>
      <button class="tab" data-act="shop">${icon.shop}Shop</button>
    </nav>`;
  const mascot = hero([6, 11, 5, 11, 2, 2, 3, 6, 0, 1, 9, 11, 10, 2, 11, 6, 1, 5, 2, 10][c], 'happy', 312);
  mascot.className = '';
  $('.logo', home).prepend(mascot);
  const pics = $('.pics', home);
  for (let k = 0; k < PER; k++) {
    const i = c * PER + k;
    const done = remix || i < save.level - 1;
    const el = document.createElement(done ? 'button' : 'div');
    el.className = `pic${!remix && k === at ? ' now' : ''}`;
    if (!done && k === at) el.dataset.n = String(save.level);
    if (done) { el.dataset.act = 'pic'; el.dataset.i = String(i); el.setAttribute('aria-label', data.levels[i].name); }
    el.append(thumb(data.levels[i], 150, done ? 'flat' : 'locked'));
    pics.append(el);
  }
}

bind(home, () => ({
  play: () => startLevel(save.level),
  settings: () => openSettings(),
  shop: () => openShop(),
  album: openAlbum,
  gift: () => (save.level < UNLOCK.gift ? toast(`Gifts start at level ${UNLOCK.gift}`) : openGift()),
  daily: () => (save.level < UNLOCK.daily ? toast(`The daily picture opens at level ${UNLOCK.daily}`) : openDaily()),
  barrel: openBarrel,
  noads: () => openNoAds(),
  pic: (el) => openPicture(data.levels[Number(el.dataset.i)], () => {}),
}));

/* ---------------------------------- play ---------------------------------- */

function startLevel(n: number, daily = -1): void {
  const isDaily = daily >= 0;
  const level = isDaily ? data.daily[daily] : levelFor(n);
  run = { n, daily, continues: 0, adUsed: false, firstTry: !retry, moved: false, spotUsed: 0 };
  retry = false;
  const sky = isDaily ? ['dusk', 'sea', 'mint', 'lilac'][daily % 4] : data.chapters[chapterOf(n)].sky;
  document.body.style.background = SKIES[sky][0];
  show(home, false); show(hud, true); show(bar, true);
  closeSheet();
  hud.innerHTML = `<div><button class="icon" data-act="pause" aria-label="Pause">${icon.pause}</button>
    <div class="mid"><h2>${isDaily ? 'Daily picture' : `Level ${n}`}</h2>${level.d && !isDaily ? `<span class="tag d${level.d}">${HARD[level.d]}</span>` : ''}</div>${gemsPill()}</div>
    <div class="meter"><i style="width:0"></i></div>`;
  view.start(level, sky);
  if (!isDaily) for (const id of BOOST_IDS) if (n >= BOOSTERS[id].unlock && !save.unlocked.includes(id)) {
    save.unlocked.push(id);
    save.boosters[id] += 2;
    void persist();
    introBooster(id);
    break;
  }
  drawBoosters();
  coachStep = '';
  hint('');
  if (n === 1 && !isDaily) { coachStep = 'tap'; view.pointHint = true; hint('Tap a cloud to send it over the picture'); }
  else if (!isDaily && n === UNLOCK.mystery && once('mystery')) hint('Mystery clouds show their colour when they reach the front', 6000);
  else if (!isDaily && n === UNLOCK.links && once('links')) hint('Clouds tied with a ribbon always leave together', 6000);
  else if (!isDaily && n === UNLOCK.ice && once('ice')) hint('Frozen clouds thaw a little every time you launch another', 6000);
  if (level.d && !isDaily) {
    const b = $('#banner');
    b.className = level.d === 2 ? 'd2' : '';
    b.innerHTML = `<h2>${HARD[level.d]}</h2>${ECONOMY.winGems[level.d]} gems if you finish it`;
    show(b, true);
    setTimeout(() => show(b, false), 1700);
  }
}

let hintTimer = 0;
function hint(text: string, ms = 0): void {
  clearTimeout(hintTimer);
  coach.textContent = text;
  show(coach, !!text);
  if (text && ms) hintTimer = window.setTimeout(() => show(coach, false), ms);
}

function onEvent(e: SimEvent): void {
  if (!run) return;
  if (e.t === 'launch') {
    run.moved = true;
    if (coachStep === 'tap') {
      const n = view.sim.launches;
      if (n === 1) { hint('It only fills its own colour, from the bottom up'); view.pointHint = false; setTimeout(() => { if (coachStep === 'tap') view.pointHint = true; }, 1600); }
      else if (n === 3) hint('The glowing rings show which bead each column needs next', 5200);
      else if (n < 3) view.pointHint = true;
      if (n >= 3) coachStep = 'done';
    }
  }
  if (e.t === 'rest' && once('rest')) hint('Beads left over? The cloud rests here. Tap it to send it again', 5200);
  if (e.t === 'merge' && once('merge')) hint('Matching clouds merge, so they only need one resting place', 5200);
  if (e.t === 'rest' && view.sim.freeSpots === 0 && once('full')) hint('No resting places left! Clear one before sending more', 5200);
}

function drawBoosters(): void {
  const open = BOOST_IDS.some((id) => save.unlocked.includes(id));
  show(bar, open);
  coach.classList.toggle('low', !open);
  bar.innerHTML = BOOST_IDS.map((id) => {
    const b = BOOSTERS[id];
    if (!save.unlocked.includes(id)) return `<div class="boost off" aria-label="${b.name}, opens at level ${b.unlock}">${icon.lock}<span>Lv ${b.unlock}</span></div>`;
    const n = save.boosters[id];
    return `<button class="boost${id === 'pluck' && view.plucking ? ' on' : ''}" data-act="boost" data-id="${id}" aria-label="${b.name}, ${n} left">${icon[id]}<span class="dot${n ? '' : ' add'}">${n || '+'}</span></button>`;
  }).join('');
}
bind(bar, () => ({ boost: (el) => useBooster(el.dataset.id as BoosterId) }));
bind(hud, () => ({ pause: openPause, shop: () => { pause(true); openShop(() => pause(false)); } }));
const pause = (on: boolean): void => { view.paused = on; };

function useBooster(id: BoosterId): void {
  if (!run || view.sim.status !== 'play' || view.paused) return;
  if (id === 'pluck' && view.plucking) { view.plucking = false; hint(''); drawBoosters(); return; }
  if (id === 'spot' && !view.canAddSpot) { toast('That is as many perches as fit'); return; }
  if (view.sim.homeStretch) { toast('Nearly there, no help needed!'); return; }
  if (save.boosters[id] < 1) { buyBooster(id); return; }
  if (id === 'pluck') { view.plucking = true; hint('Tap any waiting cloud'); drawBoosters(); return; }
  save.boosters[id]--;
  void persist();
  if (id === 'spot') { view.sim.addSpot(); run.spotUsed++; sfx.merge(); } else view.sim.rainbow(2);
  drawBoosters();
}

function introBooster(id: BoosterId): void {
  pause(true);
  const done = (): void => { closeSheet(); pause(false); };
  sheet(`<div style="font-size:92px;display:grid;place-items:center">${icon[id]}</div><h2>${BOOSTERS[id].name}</h2><p>${BOOSTERS[id].text}</p>
    <button class="btn sun" data-act="ok">Take 2 free</button>`, { label: 'New booster', acts: { ok: done }, dismiss: done });
}

function buyBooster(id: BoosterId): void {
  pause(true);
  const b = BOOSTERS[id];
  const back = (): void => { pause(false); drawBoosters(); };
  const free = save.freeBooster !== today();
  sheet(`${closeX}<div style="font-size:84px;display:grid;place-items:center">${icon[id]}</div><h2>${b.name}</h2><p>${b.text}</p>
    <button class="btn" data-act="buy">Get 1 for ${gem} ${b.cost}</button>
    ${free ? `<button class="btn pale" data-act="ad">${icon.play} Watch an ad for 1 free</button>` : ''}`, {
    label: b.name, dismiss: back,
    acts: {
      buy: () => {
        if (!spend(b.cost)) { openShop(() => buyBooster(id), 'You need more gems for that'); return; }
        save.boosters[id]++; void persist(); sfx.gems(); closeSheet(); back(); useBooster(id);
      },
      ad: () => void watchAd().then((ok) => { if (!ok) return; save.freeBooster = today(); save.boosters[id]++; void persist(); closeSheet(); back(); useBooster(id); }),
    },
  });
}

async function watchAd(): Promise<boolean> {
  cover(true);
  const p = ads.rewarded();
  if (native) cover(true);
  const ok = await p;
  cover(false);
  if (!ok) toast('No ad is available right now');
  return ok;
}

function openPause(): void {
  if (!run || view.sim.status !== 'play') return;
  pause(true);
  const resume = (): void => { closeSheet(); pause(false); };
  const risk = run.moved && run.daily < 0 && save.streak > 0;
  sheet(`${closeX}<h2>Paused</h2><p>${risk ? `Leaving now ends your sunny streak of ${save.streak}.` : 'Take your time. The clouds will wait.'}</p>${toggles()}
    <button class="btn sun" style="margin-top:20px" data-act="close">Keep playing</button>
    <button class="btn pale" data-act="again">Start over</button><button class="link" data-act="home">Leave level</button>`, {
    label: 'Paused', dismiss: resume,
    acts: { ...toggleActs(), again: () => { quit(); replay(); }, home: () => { quit(); closeSheet(); goHome(); } },
  });
}
/** Abandoning a level you have started counts as a miss. */
function quit(): void { if (run?.moved && run.daily < 0) { save.streak = 0; void persist(); } }
function replay(): void {
  if (!run) return;
  const { n, daily, moved } = run;
  retry = moved || !run.firstTry;
  closeSheet();
  startLevel(n, daily);
}

/* ------------------------------- win and lose ------------------------------ */

function onLost(): void {
  if (!run) return;
  view.plucking = false;
  const r = run;
  const cost = ECONOMY.continueCost[Math.min(r.continues, ECONOMY.continueCost.length - 1)];
  const pct = Math.min(99, Math.floor(view.sim.progress * 100));
  const c = view.sim.stranded!;
  const rich = save.gems >= cost;
  const carryOn = (): void => {
    r.continues++;
    save.stats.continues++;
    void persist();
    closeSheet();
    pause(false);
    view.sim.addSpot();
    sfx.merge();
  };
  if (!view.canAddSpot) { giveUp(); return; }
  const s = sheet(`<h2>No room to rest</h2><p>This cloud still has ${plural(c.n, 'bead')} and every resting place is taken.</p>
    <div class="meter" style="height:15px"><i style="width:${pct}%;background:var(--sun)"></i></div>
    <p style="margin:8px 0 16px;color:var(--ink)">${pct}% finished${save.streak && r.daily < 0 ? `, with a sunny streak of ${save.streak}` : ''}</p>
    ${rich ? `<button class="btn sun" data-act="pay">Add a perch ${gem} ${cost}</button>`
      : `<button class="btn sun" data-act="rescue"${store.available('rescue') ? '' : ' disabled'}>Rescue Pack ${store.price('rescue')}</button><div class="chips" style="margin:13px 0 10px">${describe(PRODUCTS.rescue.grant)}<span class="chip">${icon.spot}Keep going</span></div>`}
    ${r.adUsed ? '' : `<button class="btn" data-act="ad">${icon.play} Watch ad to continue</button>`}
    ${rich ? '' : `<button class="link" style="margin-bottom:-8px" data-act="shop">Add a perch for ${cost} gems</button>`}
    <button class="link" data-act="end">End level</button>`, {
    label: 'No room to rest',
    acts: {
      pay: () => { if (spend(cost)) carryOn(); },
      ad: () => void watchAd().then((ok) => { if (ok) { r.adUsed = true; carryOn(); } }),
      rescue: () => void buy('rescue').then((ok) => { if (ok) carryOn(); }),
      shop: () => openShop(() => onLost(), `You need ${fmt(cost - save.gems)} more gems`),
      end: giveUp,
    },
  });
  s.prepend(hero(view.level.pal[c.color], 'worried'));
}

function giveUp(): void {
  if (!run) return;
  if (run.daily < 0) save.streak = 0;
  save.stats.losses++;
  void persist();
  const s = sheet(`<h2>So close!</h2><p>Every picture can be finished without boosters. Try clearing resting clouds before you send new ones.</p>
    <button class="btn sun" data-act="again">Try again</button><button class="link" data-act="home">Home</button>`, {
    label: 'Level ended', acts: { again: () => { retry = true; replayFresh(); }, home: () => { closeSheet(); goHome(); } },
  });
  s.prepend(hero(6, 'sleepy'));
}
function replayFresh(): void { const { n, daily } = run!; closeSheet(); startLevel(n, daily); retry = false; }

async function onWin(): Promise<void> {
  if (!run) return;
  const r = run;
  const level = view.level;
  const isDaily = r.daily >= 0;
  save.stats.wins++;
  ads.noteWin();
  let gems: number;
  if (isDaily) {
    const y = today(new Date(Date.now() - 864e5));
    save.daily.streak = save.daily.last === y ? save.daily.streak + 1 : 1;
    save.daily.last = today();
    if (!save.daily.done.includes(r.daily)) save.daily.done.push(r.daily);
    gems = ECONOMY.dailyGems;
  } else {
    const clean = r.firstTry && r.continues === 0;
    save.streak = clean ? save.streak + 1 : r.continues ? save.streak : 0;
    gems = ECONOMY.winGems[level.d] + Math.min(save.streak, ECONOMY.streakMax) * ECONOMY.streakGems;
    save.level = Math.max(save.level, r.n + 1);
    save.barrel = Math.min(ECONOMY.barrelMax, save.barrel + ECONOMY.barrelPerWin);
  }
  save.gems += gems;
  void persist();
  if (save.level >= 3) ads.start();
  sfx.gems();

  let doubled = false;
  const next = (): void => { void advance(r, isDaily); };
  const render = (): void => {
    const s = sheet(`<h2>${level.name}</h2><div class="frame"></div>
      <div class="gain">${gem} +${fmt(gems)}</div>
      <div class="chips" style="margin-bottom:16px">${isDaily ? `<span class="chip">${icon.daily}${plural(save.daily.streak, 'day')} in a row</span>`
        : save.streak > 0 ? `<span class="chip">${icon.sun}Sunny streak ${save.streak}</span>` : ''}</div>
      <button class="btn sun" data-act="next">${isDaily ? 'Done' : 'Next level'}</button>
      ${doubled ? '' : `<button class="btn pale" data-act="double">${icon.play} Double the gems</button>`}
      ${native ? '<button class="link" data-act="share">Share picture</button>' : ''}`, {
      label: 'Picture finished',
      acts: {
        next,
        share: () => void share(level),
        double: () => void watchAd().then((ok) => { if (!ok) return; doubled = true; save.gems += gems; gems *= 2; void persist(); sfx.gems(); render(); }),
      },
    });
    $('.frame', s).append(thumb(level, 440, 'fused'));
  };
  render();
}

async function advance(r: Run, isDaily: boolean): Promise<void> {
  closeSheet();
  if (isDaily) { goHome(); return; }
  if (r.n % PER === 0 && r.n <= TOTAL) { chapterDone(chapterOf(r.n)); return; }
  if ([12, 45, 110].includes(r.n) && r.firstTry && r.continues === 0) askForReview();
  else await ads.maybeInterstitial(r.n);
  if (r.n === 2) { goHome(); return; }
  startLevel(save.level);
}

function chapterDone(c: number): void {
  const grant: Grant = { gems: ECONOMY.chapterGems, boosters: { spot: 1, pluck: 1, rainbow: 1 } };
  applyGrant(grant);
  void persist();
  view.confetti();
  const next = data.chapters[c + 1];
  const done = (): void => { closeSheet(); goHome(); };
  const s = sheet(`<h2>${data.chapters[c].name} complete!</h2><p>All 12 pictures are hanging in your album.</p><div class="pics" style="margin-bottom:16px"></div>
    <div class="chips">${describe(grant)}</div><button class="btn sun" data-act="ok">${next ? `On to ${next.name}` : 'Play the encore'}</button>`, { label: 'Chapter complete', acts: { ok: done }, dismiss: done });
  for (let k = 0; k < PER; k++) { const d = document.createElement('div'); d.className = 'pic'; d.append(thumb(data.levels[c * PER + k], 150, 'flat')); $('.pics', s).append(d); }
}

async function share(level: LevelDef): Promise<void> {
  const [c, g] = makeCanvas(1080, 1350);
  g.fillStyle = '#ffc931'; g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(70, 70, 940, 940, 60); g.fill();
  drawPicture(g, level, 110, 110, 860, 'fused');
  g.fillStyle = INK; g.textAlign = 'center';
  g.font = '800 92px "Baloo 2"'; g.fillText(level.name, 540, 1145);
  g.font = '700 46px Nunito'; g.fillText('Made in Drizzlings', 540, 1225);
  await sharePicture(c, level.name);
}

/* --------------------------------- screens -------------------------------- */

function openPicture(level: LevelDef, back: () => void): void {
  const s = sheet(`${closeX}<h2>${level.name}</h2><div class="frame" style="width:min(100%,300px)"></div>${native ? '<button class="btn" data-act="share">Share picture</button>' : ''}`, { label: level.name, dismiss: back, acts: { share: () => void share(level) } });
  $('.frame', s).append(thumb(level, 600, 'fused'));
}

function openAlbum(): void {
  const reached = Math.min(data.chapters.length - 1, chapterOf(Math.min(save.level, TOTAL)));
  const s = sheet(`<div class="top"><h2>Album</h2>${closeX}</div>${data.chapters.slice(0, reached + 2).map((c, i) => `<section class="chapter"><header><h3>${c.name}</h3><span>${Math.max(0, Math.min(PER, save.level - 1 - i * PER))} of ${PER}</span></header><div class="pics" data-c="${i}"></div></section>`).join('')}`, {
    label: 'Album', tall: true, dismiss: () => {},
    acts: { pic: (el) => openPicture(data.levels[Number(el.dataset.i)], openAlbum) },
  });
  // Draw chapters as they scroll into view: 240 canvases at once would stall older phones.
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const c = Number((e.target as HTMLElement).dataset.c);
    for (let k = 0; k < PER; k++) {
      const i = c * PER + k, done = i < save.level - 1;
      const el = document.createElement(done ? 'button' : 'div');
      el.className = 'pic';
      if (done) { el.dataset.act = 'pic'; el.dataset.i = String(i); el.setAttribute('aria-label', data.levels[i].name); }
      el.append(thumb(data.levels[i], 110, done ? 'flat' : 'locked'));
      e.target.append(el);
    }
  }), { root: s, rootMargin: '300px' });
  s.querySelectorAll('.pics').forEach((p) => io.observe(p));
  s.querySelectorAll('.chapter')[reached]?.scrollIntoView({ block: 'start' });
}

function openDaily(): void {
  const i = dayNumber() % data.daily.length;
  const done = save.daily.last === today();
  const level = data.daily[i];
  const s = sheet(`${closeX}<h2>Daily picture</h2><p>${done ? `You finished ${level.name}. A new picture arrives tomorrow.` : 'A new surprise every day. Finish it to see what it is.'}</p><div class="frame"></div>
    <div class="chips">${done ? `<span class="chip">${icon.daily}${plural(save.daily.streak, 'day')} in a row</span>` : `<span class="chip">${icon.gem}${ECONOMY.dailyGems}</span>`}</div>
    <button class="btn sun" data-act="${done ? 'close' : 'go'}">${done ? 'See you tomorrow' : 'Start'}</button>`, { label: 'Daily picture', dismiss: () => {}, acts: { go: () => { retry = false; startLevel(save.level, i); } } });
  $('.frame', s).append(thumb(level, 440, done ? 'fused' : 'locked'));
}

function openGift(): void {
  const ready = save.gift.last !== today();
  const d = save.gift.day % 7;
  const cell = (g: Grant, k: number): string => {
    const b = BOOST_IDS.find((id) => g.boosters?.[id]);
    const got = k < d || (!ready && d === 0 && save.gift.day > 0);
    return `<div class="day${got ? ' got' : k === d && ready ? ' now' : ''}">Day ${k + 1}${g.gems ? icon.gem : icon[b!]}${g.gems ? g.gems : 'x1'}</div>`;
  };
  const claim = (): void => {
    applyGrant(ECONOMY.gift[d]);
    save.gift = { last: today(), day: save.gift.day + 1 };
    void persist();
    sfx.gems(); view.confetti();
    closeSheet();
    drawHome();
  };
  sheet(`${closeX}<h2>Daily gift</h2><p>Miss a day? No problem, your place is kept.</p><div class="days">${ECONOMY.gift.map(cell).join('')}</div>
    <button class="btn sun" data-act="${ready ? 'claim' : 'close'}">${ready ? 'Collect' : 'Back tomorrow'}</button>`, { label: 'Daily gift', dismiss: () => {}, acts: { claim } });
}

function openBarrel(): void {
  const ok = save.barrel >= ECONOMY.barrelMin;
  sheet(`${closeX}<div style="font-size:112px;display:grid;place-items:center">${icon.barrel}</div><h2>Rain barrel</h2><p>Every level you finish adds ${ECONOMY.barrelPerWin} gems. Open it whenever you like once it holds ${fmt(ECONOMY.barrelMin)}.</p>
    <div class="gain">${gem} ${fmt(save.barrel)}</div><div class="meter" style="height:15px;margin:10px 0 20px"><i style="width:${(save.barrel / ECONOMY.barrelMax) * 100}%"></i></div>
    <button class="btn sun" data-act="open"${ok && store.available('barrel') ? '' : ' disabled'}>${ok ? `Open for ${store.price('barrel')}` : `Opens at ${fmt(ECONOMY.barrelMin)}`}</button>`, {
    label: 'Rain barrel', dismiss: () => {}, acts: { open: () => void buy('barrel').then((done) => { if (done) { closeSheet(); drawHome(); } }) },
  });
}

function openStarter(): void {
  const p = PRODUCTS.starter;
  const s = sheet(`${closeX}<h2>${p.title}</h2><p>A one-time welcome bundle. It stays in the shop if you want to think about it.</p><div class="chips">${describe(p.grant)}</div>
    <button class="btn sun" data-act="buy">Get it for ${store.price('starter')}</button><button class="link" data-act="close">Not now</button>`, { label: p.title, dismiss: () => {}, acts: { buy: () => void buy('starter').then((ok) => { if (ok) { closeSheet(); if (!run) drawHome(); } }) } });
  s.prepend(hero(2, 'happy'));
}

function openNoAds(): void {
  sheet(`${closeX}<div style="font-size:92px;display:grid;place-items:center">${icon.noads}</div><h2>Clear skies</h2><p>Remove every ad between levels, for good. Optional reward videos stay, if you want them.</p>
    <button class="btn sun" data-act="a"${store.available('noads') ? '' : ' disabled'}>No Ads ${store.price('noads')}</button>
    <button class="btn" data-act="b"${store.available('noadsplus') ? '' : ' disabled'}>Bundle ${store.price('noadsplus')}</button>
    <div class="chips" style="margin:16px 0 2px">${describe(PRODUCTS.noadsplus.grant)}</div>`, {
    label: 'No ads', dismiss: () => {},
    acts: { a: () => void buy('noads').then((ok) => { if (ok) { closeSheet(); drawHome(); } }), b: () => void buy('noadsplus').then((ok) => { if (ok) { closeSheet(); drawHome(); } }) },
  });
}

let buying = false;
async function buy(key: ProductKey): Promise<boolean> {
  if (buying) return false;
  buying = true;
  if (native) cover(true);
  const r = await store.buy(key);
  if (native) cover(false);
  buying = false;
  if (r === 'ok') { sfx.gems(); toast('Thank you! It is all yours.'); return true; }
  if (r === 'pending') toast('Waiting for approval. It will arrive as soon as it is approved.', 3200);
  if (r === 'failed') toast('The App Store did not complete that. You were not charged.', 3000);
  return false;
}

function openShop(back?: () => void, note = ''): void {
  const again = (): void => openShop(back);
  const priceBtn = (k: ProductKey, cls = ''): string => `<button class="btn ${cls}" data-act="buy" data-k="${k}"${store.available(k) ? '' : ' disabled'}>${store.price(k) || 'Soon'}</button>`;
  const row = (k: ProductKey, ic: string, cls = ''): string => `<div class="item ${cls}">${ic}<div><b>${PRODUCTS[k].title}</b>${PRODUCTS[k].note ? `<small>${PRODUCTS[k].note}</small>` : ''}</div>${priceBtn(k, cls === 'star' ? 'sun' : '')}</div>`;
  const left = ADS.freeGemsPerDay - (save.adGems.day === today() ? save.adGems.n : 0);
  sheet(`<div class="top"><h2>Shop</h2><span style="display:flex;gap:9px;align-items:center"><span class="chip">${icon.gem}<span data-gems>${fmt(save.gems)}</span></span>${closeX}</span></div>
    ${note ? `<p style="margin-top:-4px;color:var(--ink)">${note}</p>` : ''}
    ${!save.owned.includes(PRODUCTS.starter.id) ? row('starter', icon.gift, 'star') : ''}
    ${save.noAds ? '' : row('noads', icon.noads, 'sky') + row('noadsplus', icon.noads, 'sky')}
    <h3 class="sec">Gems</h3>
    ${left > 0 ? `<div class="item">${icon.gem}<div><b>${ECONOMY.adGems} gems</b><small>${left} left today</small></div><button class="btn pale" data-act="free">${icon.play} Free</button></div>` : ''}
    ${(['gems1', 'gems2', 'gems3', 'gems4'] as ProductKey[]).map((k) => row(k, icon.gem)).join('')}
    <h3 class="sec">Boosters</h3>
    ${BOOST_IDS.filter((id) => save.unlocked.includes(id)).map((id) => `<div class="item">${icon[id]}<div><b>${BOOSTERS[id].name}</b><small>You have ${save.boosters[id]}</small></div><button class="btn pale" data-act="boost" data-id="${id}">${gem} ${BOOSTERS[id].cost}</button></div>`).join('') || '<p>Boosters unlock from level 6.</p>'}
    <div class="links"><button class="link" data-act="restore">Restore purchases</button><a class="link" href="${LINKS.terms}">Terms</a>${outLink(LINKS.privacy, 'Privacy')}</div>`, {
    label: 'Shop', tall: true, dismiss: () => { if (back) back(); else if (!run) drawHome(); },
    acts: {
      buy: (el) => void buy(el.dataset.k as ProductKey).then((ok) => { if (ok) again(); }),
      free: () => void watchAd().then((ok) => {
        if (!ok) return;
        save.adGems = { day: today(), n: (save.adGems.day === today() ? save.adGems.n : 0) + 1 };
        save.gems += ECONOMY.adGems; void persist(); sfx.gems(); again();
      }),
      boost: (el) => { const id = el.dataset.id as BoosterId; if (spend(BOOSTERS[id].cost)) { save.boosters[id]++; void persist(); sfx.gems(); if (run) drawBoosters(); again(); } else toast('Not enough gems'); },
      restore: () => void restore(),
    },
  });
}
async function restore(): Promise<void> {
  cover(true);
  try { const n = await store.restore(); toast(n ? 'Purchases restored' : 'Nothing to restore on this Apple Account'); } catch { toast('Could not reach the App Store'); }
  cover(false);
  if (!run) drawHome();
}

const toggles = (): string => ([['sound', 'Sounds', ''], ['music', 'Music', ''], ...(native ? [['haptics', 'Vibration', '']] : []), ['marks', 'Colour symbols', 'Adds a shape to every colour']] as [keyof typeof save.settings, string, string][])
  .map(([k, name, note]) => `<button class="set" role="switch" aria-checked="${save.settings[k]}" data-act="toggle" data-k="${k}"><span>${name}${note ? `<small>${note}</small>` : ''}</span><span class="sw"></span></button>`).join('');
const toggleActs = (): Record<string, (el: HTMLElement) => void> => ({
  toggle: (el) => {
    const k = el.dataset.k as keyof typeof save.settings;
    save.settings[k] = !save.settings[k];
    el.setAttribute('aria-checked', String(save.settings[k]));
    if (k === 'marks') view.refreshMarks();
    void persist();
  },
});

function openSettings(): void {
  sheet(`${closeX}<h2 style="margin-bottom:14px">Settings</h2>${toggles()}
    <div class="links" style="margin-top:14px"><button class="link" data-act="restore">Restore purchases</button>${outLink(LINKS.support, 'Help')}${outLink(LINKS.privacy, 'Privacy policy')}<a class="link" href="${LINKS.terms}">Terms of use</a>${native ? '<button class="link" data-act="adprivacy">Ad privacy choices</button>' : ''}<button class="link" data-act="credits">Credits</button></div>`, {
    label: 'Settings', dismiss: () => {},
    acts: {
      ...toggleActs(), restore: () => void restore(),
      adprivacy: () => void ads.privacyOptions().catch(() => toast('No ad privacy choices are needed in your region')),
      credits: () => sheet(`<div class="top"><h2>Credits</h2>${closeX}</div><div style="text-align:left;-webkit-user-select:text;user-select:text">
        <p>Picture designs are adapted from Fluent Emoji.</p><p style="font-size:14px">${MIT}</p>
        <p>Baloo 2 and Nunito are used under the SIL Open Font License 1.1.</p>
        <p>Built with Capacitor (MIT), Google Mobile Ads, and @capgo/native-purchases (MPL 2.0, source at github.com/Cap-go/capacitor-native-purchases).</p></div>`, { label: 'Credits', tall: true, dismiss: openSettings, acts: {} }),
    },
  });
}

/* ---------------------------------- boot ---------------------------------- */

/** Its size is the notch and home-bar insets. iOS reports them as zero until just after a cold start, so it is watched. */
const insets = document.createElement('div');
insets.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:var(--b);height:var(--t)';
app.append(insets);

function resize(): void {
  const r = app.getBoundingClientRect();
  view.resize(r.width, r.height, insets.offsetHeight + 88, insets.offsetWidth + 78);
}

async function boot(): Promise<void> {
  await Promise.all([loadSave(), document.fonts?.load('800 20px "Baloo 2"').catch(() => {}), document.fonts?.load('700 16px Nunito').catch(() => {})]);
  setDemo((key) => new Promise((resolve) => {
    const c = $('#cover');
    c.innerHTML = `<section class="sheet" role="dialog" aria-label="Demo store" style="max-width:330px;color:var(--ink)"><h2>Demo store</h2><p>In the iPhone app Apple's payment sheet appears here for <b>${PRODUCTS[key].title}</b> at ${PRODUCTS[key].price}. Nothing is charged in this version.</p><button class="btn sun" data-r="1">Pretend to buy</button><button class="link" data-r="">Cancel</button></section>`;
    show(c, true);
    c.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-r]'); if (!b) return; c.onclick = null; show(c, false); c.innerHTML = ''; resolve(!!b.dataset.r); };
  }), demoAd);
  ads.onPause(holdAudio);
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('pointerup', unlockAudio, { passive: true });
  document.addEventListener('visibilitychange', () => holdAudio(document.hidden));
  const sizes = new ResizeObserver(resize);
  sizes.observe(app);
  sizes.observe(insets);
  resize();
  if (save.level === 1) startLevel(1); else goHome();
  let last = performance.now();
  const loop = (now: number): void => { view.frame((now - last) / 1000); last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  if (native) {
    void SplashScreen.hide().catch(() => {});
    void App.addListener('appStateChange', ({ isActive }) => { holdAudio(!isActive); if (isActive) void store.refresh(); else if (run && view.sim.status === 'play' && !sheetOpen()) openPause(); });
    void store.init((key) => { toast(`${PRODUCTS[key].title} delivered`); if (!run) drawHome(); }).then(() => { if (!run && !sheetOpen()) drawHome(); });
    if (save.level >= 3) ads.start();
  }
  // Test hook: lets automated tests and screenshot tooling drive the real game.
  (window as unknown as Record<string, unknown>).__drizzlings = { view, save, persist, startLevel, goHome, dismiss, ads, store };
}
void boot();
