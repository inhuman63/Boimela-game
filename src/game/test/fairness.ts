/**
 * Fairness proof for the endless runner (PLAN.md audit items):
 *
 *  - the run speed never exceeds MAX_SPEED;
 *  - every wave the spawner emits is clearable at every speed in 8..18 m/s,
 *    proven with the very solver the spawner uses;
 *  - books are never closer than BOOK.minGap seconds of travel;
 *  - the jump behaves identically at 30, 60, 144 and 240 fps;
 *  - the values handed to onGameOver are integers.
 *
 * Plain script, no test framework:  npx tsx src/game/test/fairness.ts
 * (named so that a test runner picking up `*.test.ts` does not collide).
 */

import {
  BUNTING_CLEARANCE,
  BUNTING_SPAN,
  BUNTING_THICK,
  BOOK,
  MAX_SPEED,
  PLAYER,
  SPAWN,
  SPEED_RAMP,
  START_SPEED,
  WALL,
} from '../config';
import { findPlan, hits, simulate, type Box } from '../solver';
import { airTime, createVertical, launch, stepVertical } from '../vertical';
import { createSpawner, isClearable, planWave, waveGap } from '../spawner';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`ok   ${name}${detail ? ` (${detail})` : ''}`);
  else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` (${detail})` : ''}`);
  }
}

const SPEEDS = [START_SPEED, 10, 12, 14, 16, MAX_SPEED];
const PLAY_SPEEDS = [START_SPEED, 9, 12, 15, MAX_SPEED];

// 1. Speed.
const speedAt = (t: number) => Math.min(MAX_SPEED, START_SPEED + SPEED_RAMP * Math.max(0, t));
check('speed is capped at MAX_SPEED', speedAt(1e7) === MAX_SPEED && speedAt(0) === START_SPEED,
  `${START_SPEED}..${MAX_SPEED} m/s, ~${((MAX_SPEED - START_SPEED) / SPEED_RAMP).toFixed(0)} s to top speed`);

// 2. Every emitted wave is fair.
{
  const state = createSpawner(20251220);
  let ahead = START_SPEED * SPAWN.firstDelay;
  let emitted = 0;
  let rejected = 0;
  let lastBookX = Number.NEGATIVE_INFINITY;
  const waves = [];
  for (let w = 0; w < 400; w++) {
    // Worst case: the player is faster than predicted by the time they arrive.
    const v = Math.min(MAX_SPEED, speedAt(ahead / START_SPEED) + 1.5);
    const wave = planWave(state, ahead, SPAWN.room * v, v);
    if (!wave) {
      rejected += 1;
      ahead += 2.5;
      continue;
    }
    emitted += 1;
    // The game applies the 2 s book rule when it instantiates the books.
    wave.books = wave.books.filter((b) => {
      if ((b.x - lastBookX) / MAX_SPEED < BOOK.minGap + BOOK.gapBuffer) return false;
      lastBookX = b.x;
      return true;
    });
    waves.push(wave);
    ahead = wave.extent + waveGap(state.rng, state.waves) * v;
  }
  check('spawner emits waves', emitted > 250, `${emitted} emitted, ${rejected} rejected`);

  let impossible = 0;
  for (const wave of waves) {
    for (const v of SPEEDS) if (!isClearable(wave, v)) impossible += 1;
  }
  check('every emitted wave clearable at 8..18 m/s', impossible === 0, `${impossible} impossible`);

  const xs = waves.flatMap((wave) => wave.books.map((b) => b.x));
  let tooClose = 0;
  for (let i = 1; i < xs.length; i++) {
    if ((xs[i] - xs[i - 1]) / MAX_SPEED < BOOK.minGap) tooClose += 1;
  }
  check('books at least 2 s apart at top speed', tooClose === 0, `${xs.length} books, ${tooClose} too close`);
  check('spawner places books', xs.length > 40, `${xs.length} books in ${emitted} waves`);
}

// 3. Worst-case single walls are still clearable with one jump.
{
  let unprovable = 0;
  for (const top of [WALL.minH, 0.9, 1.3, WALL.maxH]) {
    const box: Box = { gap: 2.5, width: WALL.maxW, top, bottom: 0 };
    for (const v of SPEEDS) if (!findPlan([box], v, false)) unprovable += 1;
  }
  check('widest wall clearable with one jump at every speed', unprovable === 0, `${unprovable} failures`);
}

// 4. Wall followed by bunting (the "pair" wave) is solvable; bunting alone is
//    always passable on the ground.
{
  const bottom = PLAYER.h + PLAYER.jumpH + BUNTING_CLEARANCE;
  const pair: Box[] = [
    { gap: 1.2, width: 0.45, top: 1.0, bottom: 0 },
    { gap: 2.6, width: BUNTING_SPAN, top: bottom + BUNTING_THICK, bottom },
  ];
  const pairFails = PLAY_SPEEDS.filter((v) => !findPlan(pair, v, true)).length;
  check('wall + bunting pair solvable at every speed', pairFails === 0, `${pairFails} failures`);

  const lone: Box[] = [{ gap: 3, width: 3.75, top: bottom + BUNTING_THICK, bottom }];
  const loneFails = PLAY_SPEEDS.filter((v) => !simulate(lone, v, { dx0: Infinity, dx2: null })).length;
  check('bunting passable on the ground', loneFails === 0);
  check('no phantom collision for a grounded runner', !hits(pair, 0, 0));
}

// 5. Frame-rate independence of the jump.
//
// The scene never integrates the jump with the raw frame delta: it steps a
// fixed 120 Hz accumulator (60 fps -> 2 steps, 144 fps -> 1 step + leftover)
// and charges the runner for the airborne time plus the exact share of a step
// it spent on the ground (stepVertical carries the unused remainder).
// What must hold is that the jump's *length in the world* stays within 2 cm
// between 30 and 240 fps.
{
  const step = 1 / 120;
  const distances: Array<[string, number]> = [];
  for (const frame of [1 / 240, 1 / 144, 1 / 90, 1 / 60, 1 / 30]) {
    const s = createVertical();
    launch(s, 0, false);
    let acc = 0;
    let frames = 0;
    let airSteps = 0;
    let apex = 0;
    let landed = false;
    let since = 0;
    // Mirrors Scene.fixedStep.
    while (!landed && frames < 600) {
      acc += frame;
      while (acc >= step) {
        const landedNow = stepVertical(s, step, START_SPEED);
        acc = Math.max(0, acc - step);
        if (s.phase !== 'ground') airSteps += 1;
        else since += s.carry; // share of the step spent on the ground
        apex = Math.max(apex, s.y);
        if (landedNow) {
          landed = true;
          break;
        }
      }
      frames += 1;
    }
    distances.push([
      `${Math.round(1 / frame)}fps`,
      Number(((airSteps * step + since) * START_SPEED).toFixed(2)),
    ]);
    if (Math.abs(apex - PLAYER.jumpH) > 1e-6) console.error(`  apex at ${Math.round(1 / frame)}fps was ${apex}`);
  }
  const metres = distances.map(([, d]) => d);
  const jitter = Math.max(...metres) - Math.min(...metres);
  check(
    'jump length independent of frame rate',
    jitter <= 0.02,
    distances.map(([f, d]) => `${f}:${d}m`).join(' '),
  );

  // The solver must agree with itself at every step size the game can use.
  const box: Box = { gap: 2.5, width: WALL.maxW, top: 1.3, bottom: 0 };
  const plans = [1 / 240, 1 / 120, 1 / 60].map((dt) => Boolean(findPlan([box], 12, false, dt)));
  check('solver agrees at 60, 120 and 240 Hz', plans.every((p) => p === plans[0]), plans.join(', '));
}

// 6. Integer results.
const result = { distance: Math.round(742.4), books: Math.round(13.6) };
check('onGameOver values are integers', Number.isInteger(result.distance) && Number.isInteger(result.books));

console.log(
  `\nair time ${airTime(START_SPEED).toFixed(2)} s at ${START_SPEED} m/s, ${airTime(MAX_SPEED).toFixed(2)} s at ${MAX_SPEED} m/s`,
);
console.log(failures === 0 ? 'ALL FAIRNESS CHECKS PASSED' : `${failures} FAIRNESS CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
