import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim } from '../../src/core/sim.ts';
import { decodeGrid } from '../../src/core/level.ts';
import { playBot } from '../../src/core/bots.ts';
import { BEADS } from '../../src/core/palette.ts';
import { makeRng } from '../../src/core/rng.ts';

const data = JSON.parse(readFileSync(new URL('../../src/data/levels.json', import.meta.url)));
const all = [...data.levels.map((l, i) => [`level ${i + 1}`, l]), ...data.daily.map((l, i) => [`daily ${i + 1}`, l])];

const settle = (sim) => { for (let i = 0; i < 4000 && sim.sky.length && sim.status === 'play'; i++) sim.step(1 / 60); };

/** Depth-first search over the live engine's rules, one cloud at a time. Returns true if a win exists. */
function solvable(level) {
  for (let seed = 0; seed < 4000; seed++) {
    if (playBot(level, makeRng(seed), seed % 3 ? 0.12 : 0.3) === 1) return true;
  }
  return false;
}

test('ships 240 levels in 20 chapters plus dailies', () => {
  assert.equal(data.levels.length, 240);
  assert.equal(data.chapters.length, 20);
  assert.ok(data.daily.length >= 50);
});

test('bead supply exactly matches demand for every colour of every level', () => {
  for (const [name, l] of all) {
    const need = new Array(l.pal.length).fill(0);
    for (const c of decodeGrid(l)) need[c]++;
    for (const [c, n] of l.q.flat()) need[c] -= n;
    assert.ok(need.every((v) => v === 0), `${name} supply mismatch ${need}`);
    assert.ok(l.pal.every((p) => p < BEADS.length), name);
    assert.ok(l.q.flat().every(([, n]) => n > 0), name);
  }
});

test('every level can be won without boosters or purchases', () => {
  for (const [name, l] of all) assert.ok(solvable(l), `${name} never won`);
});

test('linked clouds always come in pairs in different columns', () => {
  for (const [name, l] of all) {
    const seen = new Map();
    l.q.forEach((q, col) => q.forEach(([, , m]) => { if (m?.l) seen.set(m.l, [...(seen.get(m.l) ?? []), col]); }));
    for (const cols of seen.values()) { assert.equal(cols.length, 2, name); assert.notEqual(cols[0], cols[1], name); }
  }
});

test('live engine never deadlocks and conserves beads under random play', () => {
  const rng = makeRng(42);
  for (const [name, l] of all) {
    const sim = new Sim(l);
    for (let guard = 0; sim.status !== 'won'; guard++) {
      assert.ok(guard < 5000, `${name} stalled at ${sim.placed}/${sim.total}`);
      if (sim.status === 'lost') { if (!sim.addSpot()) break; continue; }
      const moves = [
        ...sim.queues.map((_, i) => () => sim.launchQueue(i)),
        ...sim.rest.map((_, i) => () => sim.launchRest(i)),
      ];
      const idle = sim.sky.length === 0;
      const ok = moves.sort(() => rng() - 0.5).some((m) => m() === 'ok');
      if (!ok && idle) assert.fail(`${name}: no legal move with an empty sky`);
      if (rng() < 0.6) settle(sim); else for (let i = 0; i < 12; i++) sim.step(1 / 60);
      const supply = [...sim.queues.flat(), ...sim.rest.filter(Boolean), ...sim.sky, ...(sim.stranded ? [sim.stranded] : [])].reduce((s, c) => s + c.n, 0);
      assert.equal(supply + sim.placed, sim.total, `${name} lost beads`);
    }
  }
});

test('boosters keep supply consistent and levels finishable', () => {
  const rng = makeRng(7);
  for (const [name, l] of all.filter((_, i) => i % 5 === 0)) {
    const sim = new Sim(l);
    sim.addSpot();
    for (let k = 0; k < 3; k++) {
      const col = Math.floor(rng() * sim.queues.length);
      const depth = Math.min(sim.queues[col].length - 1, 2);
      if (depth >= 0) sim.pluck(col, depth);
      sim.rainbow(2);
      settle(sim);
      if (sim.status === 'lost') sim.addSpot();
    }
    for (let guard = 0; sim.status !== 'won' && guard < 5000; guard++) {
      if (sim.status === 'lost') { if (!sim.addSpot()) break; continue; }
      const best = sim.bestRest();
      if (best >= 0) sim.launchRest(best); else sim.queues.some((_, i) => sim.launchQueue(i) === 'ok');
      settle(sim);
    }
    const supply = [...sim.queues.flat(), ...sim.rest.filter(Boolean), ...sim.sky, ...(sim.stranded ? [sim.stranded] : [])].reduce((s, c) => s + c.n, 0);
    assert.equal(supply + sim.placed, sim.total, `${name} lost beads`);
  }
});

const tiny = (over = {}) => ({ name: 't', w: 2, h: 2, pal: [0, 1], grid: '0011', cap: 1, d: 0, win: 100, q: [[[1, 2]], [[0, 2]]], ...over });

test('same-colour clouds merge while resting; a full rest row loses; a new spot rescues', () => {
  const l = { name: 'm', w: 2, h: 4, pal: [0, 1, 2], grid: '00112211', cap: 1, d: 0, win: 0, q: [[[1, 2], [1, 2], [2, 2]], [[0, 2]]] };
  const sim = new Sim(l);
  sim.launchQueue(0); settle(sim);
  sim.launchQueue(0); settle(sim);
  assert.equal(sim.rest[0].n, 4, 'merged into one cloud of 4');
  sim.launchQueue(0); settle(sim);
  assert.equal(sim.status, 'lost');
  assert.ok(sim.addSpot());
  assert.equal(sim.status, 'play');
  sim.launchQueue(1); settle(sim);
  sim.launchRest(0); settle(sim);
  sim.launchRest(1); settle(sim);
  sim.launchRest(0); settle(sim);
  assert.equal(sim.status, 'won');
});

test('a cloud following close behind can use what the first one uncovered', () => {
  const sim = new Sim(tiny());
  sim.launchQueue(1);
  sim.launchQueue(0);
  settle(sim);
  assert.equal(sim.status, 'won');
});
