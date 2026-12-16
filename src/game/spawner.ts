/**
 * Wave planning. Pure logic, no Phaser: every wave is described as boxes and
 * then *proven* clearable with the solver at the highest speed the player can
 * have when reaching it. Anything that cannot be proven is discarded, so a
 * bad random roll can never place an impossible obstacle.
 */

import {
  BUNTING_CLEARANCE,
  BUNTING_MAX_SPANS,
  BUNTING_SPAN,
  BUNTING_THICK,
  BOOK,
  PLAYER,
  SPAWN,
  WALL,
} from './config';
import { findPlan, hits, type Box } from './solver';

export interface WallRect {
  /** Distance from the runner (world x / metres to the right of it). */
  x: number;
  top: number;
  width: number;
}

export interface BuntingRect {
  x: number;
  bottom: number;
  width: number;
  spans: number;
}

/** A book. `x` is the near edge; `y` is its bottom above the ground. */
export interface BookPlan {
  x: number;
  y: number;
}

/** One wave, expressed relative to the runner (metres ahead). */
export interface Wave {
  walls: WallRect[];
  bunting: BuntingRect[];
  books: BookPlan[];
  /** Furthest extent of the wave; the next one starts after a gap from here. */
  extent: number;
}

/** Deterministic PRNG (mulberry32): a run is reproducible from its seed. */
export class Rng {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0;
  }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  int(lo: number, hi: number): number {
    return Math.min(hi, Math.floor(this.range(lo, hi + 1)));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  /** Pick one of `weighted` according to its weight (first match wins). */
  weighted<T>(weighted: Array<[T, number]>): T {
    const total = weighted.reduce((sum, [, w]) => sum + w, 0);
    let roll = this.next() * total;
    for (const [item, w] of weighted) {
      roll -= w;
      if (roll <= 0) return item;
    }
    return weighted[weighted.length - 1][0];
  }
}

export interface SpawnerState {
  /** World x of the runner at the time the next wave is planned. */
  rng: Rng;
  /** How many waves have been planned (drives the difficulty ramp). */
  waves: number;
  /** Horizontal room (m) the planner is allowed to use for the next wave. */
  room: number;
  /** Whether the previous wave was cleared with a jump (for variety). */
  lastWasJump: boolean;
}

export function createSpawner(seed: number): SpawnerState {
  return { rng: new Rng(seed), waves: 0, room: 0, lastWasJump: false };
}

/** The boxes of a wave, as the solver sees them. */
export function waveBoxes(wave: Wave): Box[] {
  const out: Box[] = [];
  for (const w of wave.walls) out.push({ gap: w.x, width: w.width, top: w.top, bottom: 0 });
  for (const b of wave.bunting) {
    out.push({
      gap: b.x,
      width: b.width,
      top: b.bottom + BUNTING_THICK,
      bottom: b.bottom,
    });
  }
  out.sort((a, b) => a.gap - b.gap);
  return out;
}

/** Is there a legal jump plan through this wave at `speed`? */
export function isClearable(wave: Wave, speed: number, dt = 1 / 240): boolean {
  const boxes = waveBoxes(wave);
  if (boxes.length === 0) return true;
  // Nothing may already overlap the runner at planning time.
  if (hits(boxes, 0, 0)) return false;
  return findPlan(boxes, speed, true, dt) !== null;
}

/**
 * The gap (seconds of travel) before the next wave. Shrinks slowly as the
 * run gets longer; the solver still has the final say on fairness.
 */
export function waveGap(rng: Rng, waves: number): number {
  const ramp = Math.min(1, waves / 30);
  const lo = SPAWN.gapMin - 0.1 * ramp;
  const hi = SPAWN.gapMax - 0.2 * ramp;
  return rng.range(lo, hi);
}

/**
 * How long (seconds of travel) the first wave stays away: a relaxed start so
 * the player can find the rhythm before anything is in the way.
 */
export function spawnDelay(rng: Rng): number {
  return SPAWN.firstDelay + rng.range(0, 0.6);
}

/**
 * Plan one wave that starts `startAhead` metres in front of the runner and
 * fits into `room` metres. Returns the wave, or null if nothing could be
 * proven clearable (the caller simply waits and tries again later).
 *
 * Books are attached here but their spacing is decided by the caller (which
 * knows the clock); see `planWave`'s `book` callback.
 */
export function planWave(
  state: SpawnerState,
  startAhead: number,
  room: number,
  speed: number,
): Wave | null {
  const { rng } = state;
  const horizonEnd = startAhead + room;
  const wave: Wave = { walls: [], bunting: [], books: [], extent: startAhead };

  // What the player faces here: a wall (jump), bunting (stay low), a wall then
  // bunting (double jump) or two walls. Difficulty ramps with the waves.
  const progress = Math.min(1, state.waves / 25);
  const kind = rng.weighted<string>(
    (
      [
        ['wall', 3],
        ['bunting', state.lastWasJump ? 4 : 2],
        ['pair', state.waves > 3 ? 2 : 0],
        ['wallwall', state.waves > 7 ? 1 + progress : 0],
      ] as Array<[string, number]>
    ).filter(([, w]) => w > 0),
  );

  let cursor = startAhead;
  if (kind === 'wall' || kind === 'wallwall' || kind === 'pair') {
    const walls = kind === 'wallwall' ? 2 : 1;
    for (let i = 0; i < walls; i++) {
      const w = planWall(rng, progress);
      if (cursor + w.width > horizonEnd) return null;
      wave.walls.push({ x: cursor, top: w.top, width: w.width });
      cursor += w.width + speed * rng.range(0.35, 0.55);
    }
    // A second wall must read as a pair, not as two separate jumps in quick
    // succession: it goes right behind the first one, so it is the *same*
    // jump. Anything further apart is unfair at high speed (the player lands
    // in between with no time to jump again). The solver verifies the result.
    if (walls === 2) {
      const first = wave.walls[0];
      const gap = rng.range(0.15, 0.45);
      let second = planWall(rng, progress);
      second = { top: Math.min(second.top, first.top + 0.25), width: Math.min(second.width, 0.9) };
      const secondX = first.x + first.width + gap;
      if (secondX + second.width > horizonEnd) return null;
      wave.walls[1] = { x: secondX, top: second.top, width: second.width };
      // Keep a trailing gap after the last wall, like a single wall wave.
      cursor = secondX + second.width + speed * rng.range(0.35, 0.55);
    }
    // Books sit over each wall (the caller filters the 2 s spacing rule).
    for (const w of wave.walls) {
      if (rng.chance(BOOK.chance)) {
        wave.books.push({ x: w.x + w.width * 0.5, y: rng.range(BOOK.minY, BOOK.maxY) });
      }
    }
  }
  if (kind === 'bunting' || kind === 'pair') {
    const b = planBunting(rng);
    if (cursor + b.width > horizonEnd) return null;
    wave.bunting.push({ x: cursor, bottom: b.bottom, width: b.width, spans: b.spans });
    if (rng.chance(BOOK.chance)) wave.books.push({ x: cursor + b.width * 0.5, y: rng.range(BOOK.minY, BOOK.maxY) });
    cursor += b.width;
  }

  wave.extent = cursor;
  if (!isClearable(wave, speed)) return null;

  state.waves += 1;
  state.lastWasJump = wave.walls.length > 0;
  return wave;
}

function planWall(rng: Rng, progress: number): { top: number; width: number } {
  // Taller walls are wider (they must be cleared earlier), so both follow the
  // same "reach" the solver then verifies.
  const top = rng.range(WALL.minH, WALL.minH + (WALL.maxH - WALL.minH) * (0.55 + 0.45 * progress));
  const reach = WALL.widthFrac * (1 - 0.25 * (top / WALL.maxH));
  const width = Math.max(WALL.minW, Math.min(WALL.maxW, rng.range(0.5, 1.5) * reach * 2.2));
  return { top, width };
}

function planBunting(rng: Rng): { bottom: number; width: number; spans: number } {
  const spans = rng.int(1, BUNTING_MAX_SPANS);
  // Underside above any jump apex (runner head + apex height + clearance):
  // a ground jump passes *under* the bunting, so the rule is only "do not be
  // mid-jump here", which is always possible.
  const bottom = PLAYER.h + PLAYER.jumpH + BUNTING_CLEARANCE;
  return { bottom, width: spans * BUNTING_SPAN, spans };
}
