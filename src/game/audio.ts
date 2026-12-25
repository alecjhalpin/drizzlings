import { save } from './save.ts';

/** All sound is synthesised, so the app ships no audio files and needs no licences. */
let ctx: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let noise: AudioBuffer;
let held = false;
let lastPlop = 0;
let timer = 0;

const SCALE = [0, 2, 4, 7, 9];
const note = (step: number, root = 60): number => 440 * 2 ** ((root + 12 * Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] - 69) / 12);

export function unlockAudio(): void {
  if (ctx) { if (ctx.state !== 'running' && !held) void ctx.resume(); return; }
  try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
  const limiter = ctx.createDynamicsCompressor();
  limiter.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(limiter);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(limiter);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  music();
}

export function holdAudio(on: boolean): void {
  held = on;
  if (ctx) void (on ? ctx.suspend() : ctx.resume());
}

function tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0, slide = 1, bus = master): void {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function hiss(dur: number, vol: number, from: number, to: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.15);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.4);
  s.stop(t + dur);
}

const on = (): boolean => !!ctx && !held && save.settings.sound && ctx.state === 'running';
export const sfx = {
  /** Bead landing: a tiny marimba note that climbs as the picture grows. */
  plop(height: number): void {
    if (!on() || ctx!.currentTime - lastPlop < 0.028) return;
    lastPlop = ctx!.currentTime;
    const f = note(Math.floor(height * 14) + Math.floor(Math.random() * 3), 60);
    tone(f, 0.16, 0.13);
    tone(f * 3, 0.05, 0.03);
  },
  launch(): void { if (on()) { hiss(0.28, 0.12, 500, 1900); tone(330, 0.12, 0.08, 'triangle', 0, 1.5); } },
  rest(): void { if (on()) tone(262, 0.2, 0.12, 'triangle', 0, 0.75); },
  merge(): void { if (on()) { tone(note(5), 0.16, 0.14, 'triangle'); tone(note(9), 0.3, 0.14, 'triangle', 0.07); } },
  clean(n: number): void { if (on()) [0, 2, 4].forEach((s, i) => tone(note(8 + Math.min(n, 8) + s), 0.28, 0.09, 'sine', i * 0.05)); },
  no(): void { if (on()) tone(190, 0.14, 0.12, 'triangle', 0, 0.8); },
  tap(): void { if (on()) tone(620, 0.06, 0.08, 'triangle', 0, 1.2); },
  thaw(): void { if (on()) { hiss(0.2, 0.14, 5000, 2200, 'highpass'); tone(1400, 0.2, 0.05, 'sine', 0, 1.6); } },
  thunder(): void { if (on()) { hiss(1.1, 0.55, 420, 50, 'lowpass'); hiss(0.12, 0.3, 2600, 500, 'bandpass'); } },
  gems(): void { if (on()) [0, 1, 2, 3].forEach((i) => tone(note(12 + i * 2), 0.14, 0.07, 'sine', i * 0.05)); },
  fuse(): void { if (on()) hiss(0.9, 0.16, 900, 4200); },
  win(): void { if (on()) [0, 2, 4, 5, 7, 9, 10].forEach((s, i) => { tone(note(5 + s), 0.5, 0.12, 'triangle', i * 0.075); tone(note(s), 0.6, 0.07, 'sine', i * 0.075); }); },
  rainbow(): void { if (on()) for (let i = 0; i < 12; i++) tone(note(4 + i), 0.3, 0.07, 'sine', i * 0.035); },
};

/** Slow generative kalimba over soft pads; never repeats exactly, so it does not grate. */
function music(): void {
  const chords = [[0, 2, 4], [-3, 0, 2], [-2, 1, 3], [-5, -1, 2]];
  let beat = 0;
  const tick = (): void => {
    if (!ctx) return;
    const want = save.settings.music && !held ? 0.5 : 0;
    musicBus.gain.setTargetAtTime(want, ctx.currentTime, 0.4);
    if (want && ctx.state === 'running') {
      const chord = chords[Math.floor(beat / 8) % chords.length];
      if (beat % 8 === 0) chord.forEach((s) => pad(note(s, 48), 5.2));
      if (Math.random() < 0.62) {
        const f = note(chord[Math.floor(Math.random() * 3)] + 5 * (1 + Math.floor(Math.random() * 2)), 60);
        tone(f, 1.1, 0.07, 'sine', Math.random() * 0.02, 1, musicBus);
        tone(f * 2.01, 0.35, 0.018, 'sine', 0, 1, musicBus);
      }
      beat++;
    }
  };
  window.clearInterval(timer);
  timer = window.setInterval(tick, 560);
}
function pad(freq: number, dur: number): void {
  const t = ctx!.currentTime;
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = 'triangle';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.035, t + 1.4);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(musicBus);
  o.start(t);
  o.stop(t + dur);
}
