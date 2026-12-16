/**
 * Headless, frame-accurate fairness solver.
 *
 * The spawner uses it to refuse any wave it cannot *prove* is clearable at
 * the highest speed the player could have when reaching that wave. The tests
 * use these same functions, so the proof and the test are the same code.
 * No Phaser imports here.
 */

import { PLAYER } from './config';
import { createVertical, stepVertical, tryJump, type VerticalState } from './vertical';

/**
 * One box in front of the take-off point.
 * `bottom = 0`: a wall, jump over it. `bottom > 0`: bunting you pass *under*
 * (so you must not be mid-jump there).
 */
export interface Box {
  /** Distance from the take-off point to the near edge, metres. */
  gap: number;
  width: number;
  /** Top of the box above the ground. */
  top: number;
  /** Bottom of the box above the ground. */
  bottom: number;
}

export interface Plan {
  /** Distance (m) travelled before the first take-off. */
  dx0: number;
  /** Distance (m) travelled before the second take-off, if any. */
  dx2: number | null;
}

const EPS = 1e-4;
/** Simulation rate of the solver, steps per second. */
const RATE = 240;

/** True when the body overlaps the box horizontally at `x` and touches it. */
export function hits(boxes: Box[], x: number, y: number): boolean {
  const hw = PLAYER.w / 2;
  for (const b of boxes) {
    if (x + hw < b.gap - EPS || x - hw > b.gap + b.width + EPS) continue;
    if (b.bottom > EPS) {
      if (y + PLAYER.h > b.bottom) return true; // head into the bunting
    } else if (y < b.top) {
      return true; // body into the wall
    }
  }
  return false;
}

/**
 * Run the exact game motion from the take-off point. Jumps happen after
 * `plan.dx0` / `plan.dx2` metres. Returns true when nothing is hit.
 *
 * `dt` is the integration step (1/240 s in the spawner's proof, 1/120 s in
 * tests that exercise frame-rate independence).
 */
export function simulate(boxes: Box[], v: number, plan: Plan, dt = 1 / RATE): boolean {
  if (boxes.length === 0) return true;
  const last = boxes[boxes.length - 1];
  const endX = last.gap + last.width + 1.5;
  const steps = Math.max(1, Math.ceil((endX / v) / dt));

  const s: VerticalState = createVertical();
  const jumps: number[] = [];
  if (Number.isFinite(plan.dx0)) jumps.push(plan.dx0);
  if (plan.dx2 !== null) jumps.push(plan.dx2);

  let x = 0;
  let airborne = false;
  for (let i = 0; i < steps; i++) {
    while (jumps.length > 0 && x >= jumps[0] - EPS) {
      jumps.shift();
      // Exactly what a tap does in the game: `tryJump` semantics.
      if (tryJump(s)) airborne = true;
    }
    if (hits(boxes, x, s.y)) return false;
    if (stepVertical(s, dt, v) && airborne) airborne = false;
    x += v * dt;
  }
  return true;
}

/** Distances (m) after the first take-off at which a double jump is tried. */
export function secondJumpOffsets(): number[] {
  const out: number[] = [];
  for (let d = 0.2; d <= 3.0; d += 0.1) out.push(Number(d.toFixed(2)));
  return out;
}

/**
 * Find a jump plan that clears every box at speed `v`, or null.
 *
 * 1. Grounded: walk under the bunting, walk between far walls.
 * 2. One jump, taking off 0.2 - 4 m before the first box (fine scan), which
 *    is what a player naturally does when they see it coming.
 * 3. Two jumps (when `allowDouble`): the fallback for very wide walls.
 */
export function findPlan(boxes: Box[], v: number, allowDouble = true, dt = 1 / RATE): Plan | null {
  if (boxes.length === 0) return { dx0: 0, dx2: null };
  if (simulate(boxes, v, { dx0: Infinity, dx2: null }, dt)) {
    return { dx0: Infinity, dx2: null };
  }

  // 2. Single jumps, checked from late to early take-off.
  for (let lead = 0.2; lead <= 4.0001; lead += 0.05) {
    const dx0 = Number((boxes[0].gap - lead).toFixed(3));
    if (dx0 >= 0 && simulate(boxes, v, { dx0, dx2: null }, dt)) return { dx0, dx2: null };
  }
  if (!allowDouble) return null;

  // 3. Double jumps.
  for (let lead = 0.2; lead <= 3.0001; lead += 0.2) {
    const dx0 = boxes[0].gap - lead;
    if (dx0 < 0) break;
    for (const off of secondJumpOffsets()) {
      const plan: Plan = { dx0, dx2: dx0 + off };
      if (simulate(boxes, v, plan, dt)) return plan;
    }
  }
  return null;
}
