// Temporary: plays the game by itself so the simulator can be photographed.
(async () => {
  const MODE = '__MODE__', log = (...a) => console.log('TOUR ' + a.join(' '));
  const P = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins : null;
  if (MODE === 'mid' && P) { // keep the consent form off the pictures
    const real = window.Capacitor.nativePromise.bind(window.Capacitor);
    window.Capacitor.nativePromise = (plugin, ...a) => plugin === 'AdMob' ? Promise.reject(new Error('off for pictures')) : real(plugin, ...a);
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const seed = async (o) => {
    const text = JSON.stringify(o);
    if (P) await P.Preferences.set({ key: 'drizzlings.save', value: text }); else localStorage.setItem('drizzlings.save', text);
  };
  const base = { v: 1, gems: 2000, boosters: { spot: 2, pluck: 2, rainbow: 2 }, unlocked: ['spot', 'pluck', 'rainbow'], seen: ['starter-offer', 'mystery', 'links', 'ice'], gift: { last: 'x', day: 1 }, daily: { last: '', streak: 1, done: [1, 2] } };
  if (MODE !== 'fresh' && !localStorage.getItem('tour-' + MODE)) {
    localStorage.setItem('tour-' + MODE, '1');
    await seed({ ...base, level: MODE === 'mid' ? 20 : 1, noAds: MODE === 'mid' });
    location.reload(); return;
  }
  while (!window.__drizzlings) await wait(100);
  await wait(3000);
  const probe = () => { const d = document.body.appendChild(document.createElement('i')); d.style.cssText = 'position:fixed;padding:var(--t) 0 var(--b)'; const c = getComputedStyle(d), t = c.paddingTop + ' ' + c.paddingBottom; d.remove(); return t; };
  log('board top', window.__drizzlings.view.top, 'bottom', window.__drizzlings.view.bottom); log('start', MODE, innerWidth + 'x' + innerHeight, 'dpr', devicePixelRatio, 'insets', probe());
  if (MODE === 'ad' && P) {
    try {
      await P.AdMob.initialize({ initializeForTesting: true }); log('ads initialised');
      await P.AdMob.prepareInterstitial({ adId: 'ca-app-pub-3940256099942544/4411468910', isTesting: true }); log('ad loaded');
      await wait(9000);
      await P.AdMob.showInterstitial(); log('ad shown');
    } catch (e) { log('AD FAILED', e?.message || e); }
    return;
  }
  const { view } = window.__drizzlings;
  let last = '', frames = 0, slow = 0, prev = performance.now();
  (function f(t) { frames++; if (t - prev > 34) slow++; prev = t; requestAnimationFrame(f); })(prev);
  setInterval(() => { log('frames in 10s', frames, 'slow', slow); frames = slow = 0; }, 10000);
  for (;;) {
    await wait(330);
    const s = document.querySelector('.sheet');
    const now = s ? 'sheet ' + (s.querySelector('h2')?.textContent || s.getAttribute('aria-label')) : view.sim ? view.sim.status + ' ' + (document.querySelector('#hud h2')?.textContent || '') : 'home';
    if (now !== last) { log(now); last = now; }
    if (s) {
      await wait(4500);
      const b = ['next', 'ok', 'pay', 'close', 'again'].map((a) => s.querySelector(`[data-act=${a}]`)).find(Boolean);
      if (b?.isConnected) { b.click(); await wait(900); }
    } else if (!document.querySelector('#home').hidden) { document.querySelector('#play')?.click(); await wait(1500); }
    else if (view.sim?.status === 'play') {
      const q = view.suggestion();
      if (q && view.sim.sky.length < 3) { const p = view.place(q.kind, q.i); view.tap(p.x, p.y); }
    }
  }
})();
