/**
 * Vertical motion of the runner: the one shared jump model.
 *
 * The jump is deliberately *not* raw gravity:
 *
 *   rise : head(t) = from + (target - from) * easeOutSine(t / riseTime)
 *   apex : head(t) = target, held briefly (APEX_HOLD)
 *   fall : head(t) = target - g(v) * t ^ 2 / 2,  g(v) = gravity * (v / 8)^2
 *
 * Why: a ballistic jump travels three times as far at 18 m/s as at 8 m/s,
 * which turns any fixed obstacle width from "trivial" into "impossible" as
 * the player speeds up. Here the rising part is speed independent (a snappy
 * arcade hop) and only the fall speeds up with the run, which keeps the jump
 * length within ~1.7x across the whole 8-18 m/s range.
 *
 * The same functions drive the live game, the offline fairness solver
 * (`solver.ts`) and the tests, so they can never disagree about a jump.
 */

import { AIR_FACTOR, PLAYER, START_SPEED } from './config';

export type Phase = 'ground' | 'rise' | 'apex' | 'fall';

/** Vertical state. `y` is the head height above the ground surface. */
export interface VerticalState {
  phase: Phase;
  y: number;
  from: number;
  target: number;
  /** Seconds elapsed in the current rise (only while `phase === 'rise'`). */
  riseT: number;
  /** Seconds elapsed in the apex hold (only while `phase === 'apex'`). */
  apexT: number;
  /** Seconds elapsed in the fall (only while `phase === 'fall'`). */
  fallT: number;
  /** Unused remainder of the last step on the ground (carried to the next). */
  carry: number;
  /** Unused remainder of the last public step (see `stepVertical`). */
  rest: number;
  /** A double jump was already used during this air-time. */
  doubled: boolean;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export const easeOutSine = (p: number) => Math.sin(clamp(p, 0, 1) * Math.PI * 0.5);

/** How long the apex is held, seconds. */
export const APEX_HOLD = 0.04;

/** Seconds to rise from `from` to `target`. Bigger jumps rise for longer. */
export function riseTime(from: number, target: number): number {
  return PLAYER.rise * clamp((target - from) / PLAYER.jumpH, 0.3, 1);
}

/**
 * Downward acceleration during the fall at run speed `v`.
 * Scaling with v^2 is what keeps the jump *distance* roughly constant.
 */
export function fallGravity(v: number): number {
  return PLAYER.gravity * clamp((v / START_SPEED) ** 2, 1, AIR_FACTOR);
}

export function createVertical(): VerticalState {
  return {
    phase: 'ground',
    y: 0,
    from: 0,
    target: 0,
    riseT: 0,
    apexT: 0,
    fallT: 0,
    carry: 0,
    rest: 0,
    doubled: false,
  };
}

/** Can the player jump right now? Grounded, or the double is still unused. */
export function canJump(s: VerticalState): boolean {
  return s.phase === 'ground' || !s.doubled;
}

/**
 * Take off. Returns true when the tap was used.
 * - Grounded: a full-height jump.
 * - Airborne: the double jump, rising from the current head height to at
 *   least the full apex height, so it can never cancel momentum.
 */
export function tryJump(s: VerticalState): boolean {
  if (s.phase === 'ground') {
    launch(s, 0, false);
    return true;
  }
  if (s.doubled) return false;
  launch(s, Math.max(0, s.y), true);
  return true;
}

/** Launch from head height `from`. `doubled` marks a double jump. */
export function launch(s: VerticalState, from: number, doubled: boolean): void {
  s.from = from;
  s.target = doubled ? Math.max(PLAYER.jumpH, from + PLAYER.jumpH * PLAYER.doubleH) : PLAYER.jumpH;
  s.phase = 'rise';
  s.riseT = 0;
  s.apexT = 0;
  s.fallT = 0;
  s.doubled = doubled;
}

/**
 * Advance by `dt` seconds at run speed `v`, up to but not stopping at the
 * moment of touchdown: `s.rest` reports the unused share of `dt` after the
 * runner's feet reach the ground (0 when still airborne). Callers charge the
 * runner for the airborne time plus that share, so the jump distance does not
 * depend on the frame rate. Call it at a fixed 120 Hz step.
 */
export function stepVertical(s: VerticalState, dt: number, v: number): boolean {
  s.rest = 0;
  let landed = false;
  let used = 0; // time consumed by the phase transition at the start
  switch (s.phase) {
    case 'rise': {
      s.riseT += dt;
      const T = riseTime(s.from, s.target);
      if (s.riseT >= T) {
        s.y = s.target;
        s.phase = 'apex';
        s.apexT = s.riseT - T;
        used = T - (s.riseT - dt);
      } else {
        s.y = s.from + (s.target - s.from) * easeOutSine(s.riseT / T);
      }
      break;
    }
    case 'apex': {
      s.y = s.target;
      s.apexT += dt;
      if (s.apexT >= APEX_HOLD) {
        s.phase = 'fall';
        s.fallT = s.apexT - APEX_HOLD;
        used = APEX_HOLD - (s.apexT - dt);
      }
      break;
    }
    case 'fall': {
      s.fallT += dt;
      s.y = s.target - 0.5 * fallGravity(v) * s.fallT * s.fallT;
      if (s.y <= 0) {
        // Solve the exact touchdown rather than stopping at a negative height.
        const T = Math.sqrt((2 * s.target) / fallGravity(v));
        const touchdown = T - (s.fallT - dt); // seconds into this step
        used += touchdown;
        s.fallT = T;
        s.y = 0;
        s.phase = 'ground';
        s.doubled = false;
        landed = true;
        s.rest = Math.max(0, dt - used);
      }
      break;
    }
    default:
      break;
  }
  // On the ground: the unused remainder is carried into the next step.
  s.carry = s.phase === 'ground' && !landed ? s.carry + dt : s.rest;
  return landed;
}

/** Head height after `t` seconds of a ground jump made at run speed `v`. */
export function headAt(t: number, v = START_SPEED): number {
  if (t <= 0) return 0;
  const T = riseTime(0, PLAYER.jumpH);
  if (t < T) return PLAYER.jumpH * easeOutSine(t / T);
  const tFall = t - T - APEX_HOLD;
  if (tFall <= 0) return PLAYER.jumpH;
  return Math.max(0, PLAYER.jumpH - 0.5 * fallGravity(v) * tFall * tFall);
}

/** Seconds a full ground jump stays in the air at run speed `v`. */
export function airTime(v = START_SPEED): number {
  return riseTime(0, PLAYER.jumpH) + APEX_HOLD + Math.sqrt((2 * PLAYER.jumpH) / fallGravity(v));
}
