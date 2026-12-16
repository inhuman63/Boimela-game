/**
 * Vertical motion of the runner: the one shared jump model.
 *
 * The jump is deliberately *not* raw gravity:
 *
 *   rise : y(t) = from + (target - from) * easeOutSine(t / riseTime)
 *   apex : y(t) = target, held briefly (APEX_HOLD)
 *   fall : y(t) = target - g(v) * t ^ 2 / 2,  g(v) = gravity * (v / 8)^2
 *
 * `y` is the runner's feet height above the ground surface (0 on the ground,
 * PLAYER.jumpH at the apex of a single jump). The same functions drive the
 * live game, the offline fairness solver (`solver.ts`) and the tests, so they
 * can never disagree about a jump.
 *
 * Why the speed-scaled fall: a ballistic jump travels three times as far at
 * 18 m/s as at 8 m/s, which turns any fixed obstacle width from "trivial"
 * into "impossible" as the player speeds up. Here the rising part is speed
 * independent (a snappy arcade hop) and only the fall speeds up with the run,
 * which keeps the jump length within ~1.7x across the whole 8-18 m/s range.
 */

import { AIR_FACTOR, PLAYER, START_SPEED } from './config';

export type Phase = 'ground' | 'rise' | 'apex' | 'fall';

/** Vertical state. `y` is the feet height above the ground surface. */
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
  /** Seconds of the last public step spent on the ground (after touchdown). */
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
 * - Airborne: the double jump, rising from the current height to at least the
 *   full apex height, so it can never cancel momentum.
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

/** Launch from feet height `from`. `doubled` marks a double jump. */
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
 * Advance by `dt` seconds at run speed `v`, carrying any leftover time
 * across phase transitions (rise -> apex -> fall -> ground) so the motion is
 * exactly the same at any step size. Returns true when touchdown happened
 * during this step; `s.rest` then reports the share of `dt` spent on the
 * ground after touchdown.
 */
export function stepVertical(s: VerticalState, dt: number, v: number): boolean {
  s.rest = 0;
  let remaining = Math.max(0, dt);
  let landed = false;

  // Guard against pathological dt values while still consuming all time.
  let guard = 0;
  while (remaining > 1e-12 && guard++ < 16) {
    switch (s.phase) {
      case 'rise': {
        const T = riseTime(s.from, s.target);
        const need = T - s.riseT;
        if (remaining < need) {
          s.riseT += remaining;
          s.y = s.from + (s.target - s.from) * easeOutSine(s.riseT / T);
          remaining = 0;
        } else {
          remaining -= Math.max(0, need);
          s.riseT = T;
          s.y = s.target;
          s.phase = 'apex';
          s.apexT = 0;
        }
        break;
      }
      case 'apex': {
        const need = APEX_HOLD - s.apexT;
        if (remaining < need) {
          s.apexT += remaining;
          s.y = s.target;
          remaining = 0;
        } else {
          remaining -= Math.max(0, need);
          s.apexT = APEX_HOLD;
          s.y = s.target;
          s.phase = 'fall';
          s.fallT = 0;
        }
        break;
      }
      case 'fall': {
        const g = fallGravity(v);
        const tGround = Math.sqrt((2 * s.target) / g);
        const need = tGround - s.fallT;
        if (remaining < need) {
          s.fallT += remaining;
          s.y = Math.max(0, s.target - 0.5 * g * s.fallT * s.fallT);
          remaining = 0;
        } else {
          remaining -= Math.max(0, need);
          s.fallT = tGround;
          s.y = 0;
          s.phase = 'ground';
          s.doubled = false;
          landed = true;
          s.rest = remaining;
          remaining = 0;
        }
        break;
      }
      default: {
        // Grounded: the whole step is spent on the ground.
        s.rest = remaining;
        remaining = 0;
        break;
      }
    }
  }
  return landed;
}

/** Feet height after `t` seconds of a ground jump made at run speed `v`. */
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
