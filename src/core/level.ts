/** Shared level format. Kept compact because every level ships inside the app. */

/** [colour index into `pal`, bead count, optional modifiers] */
export type CloudDef = [color: number, n: number, mod?: CloudMod];

export interface CloudMod {
  /** Colour stays hidden until the cloud reaches the front of its queue. */
  m?: 1;
  /** Link group: both clouds with the same id launch together. */
  l?: number;
  /** Ice: number of launches needed (while at the front) before it thaws. */
  i?: number;
}

export type Difficulty = 0 | 1 | 2; // normal, hard, very hard

export interface LevelDef {
  name: string;
  w: number;
  h: number;
  /** Master-palette indices used by this picture. */
  pal: number[];
  /** Row-major from the BOTTOM row up; each char is a base-36 index into `pal`. */
  grid: string;
  q: CloudDef[][];
  /** Starting rest spots. */
  cap: number;
  d: Difficulty;
  /** Win rate of the simulated casual player, 0-100. Used by tests and tuning. */
  win: number;
}

export function decodeGrid(level: Pick<LevelDef, 'w' | 'h' | 'grid'>): Uint8Array {
  const out = new Uint8Array(level.w * level.h);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(level.grid[i], 36);
  return out;
}

/**
 * How many beads one pass of colour `c` with `n` beads would place, given column heights.
 * A cloud pours every consecutive matching bead in a column before drifting to the next.
 */
export function pourable(grid: Uint8Array, w: number, h: number, heights: ArrayLike<number>, c: number, n: number): number {
  let left = n;
  for (let x = 0; x < w && left > 0; x++) {
    let y = heights[x];
    while (y < h && left > 0 && grid[y * w + x] === c) {
      y++;
      left--;
    }
  }
  return n - left;
}
