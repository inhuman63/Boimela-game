/**
 * Tunable game parameters. Everything is in metres and seconds.
 *
 * The world is 9 x 16 m (portrait). The camera zoom is chosen from the
 * container size, so the simulation is identical on every screen and device
 * pixel ratio.
 */

export const START_SPEED = 8;
export const MAX_SPEED = 18;
/** Roughly a minute of play to reach top speed. */
export const SPEED_RAMP = (MAX_SPEED - START_SPEED) / 60;

/** Design size of the visible world (metres); phones show about this much. */
export const VIEW_W = 9;
export const VIEW_H = 16;
/** Distance from the left edge to the runner's centre (about a third in). */
export const RUNNER_X = 3.2;
/**
 * Where the camera sits: the ground line is this far from the bottom of the
 * screen and the sky above it is this tall. Above that is sky (and the sun).
 */
export const CAM = { groundAboveBottom: 2.3, skyHeight: 6.2 } as const;
/** Off-screen range in which entities still exist. */
export const DESPAWN_X = -3;

export const PLAYER = {
  /** Sprite size in metres (a runner, life-size); the collider is forgiving. */
  w: 1.05,
  h: 2.25,
  /** Head height at the apex (higher than the bunting's underside). */
  jumpH: 4.7,
  /** Seconds to reach the apex. */
  rise: 0.15,
  /** Downward acceleration at 8 m/s (falls scale with the square of speed). */
  gravity: 14.7,
  /** A double jump from a fall raises the head to at least this fraction. */
  doubleH: 0.8,
  colliderW: 0.62,
  colliderH: 0.92,
} as const;

/** Constants inside the vertical model (shared with the solver). */
export const APEX_HOLD = 0.04;
/** Air-speed factor: 1 at START_SPEED, (MAX/START)^2 at MAX_SPEED. */
export const AIR_FACTOR = (MAX_SPEED / START_SPEED) ** 2;

export const WALL = {
  /** Wall widths are generated up to (this fraction of) the clearable max. */
  widthFrac: 0.6,
  minH: 0.4,
  maxH: 2.6,
  minW: 0.35,
  maxW: 2.0,
} as const;

/** Bunting: the underside sits above the apex (head + clearance). */
export const BUNTING_CLEARANCE = 0.55;
export const BUNTING_SPAN = 1.25;
export const BUNTING_MAX_SPANS = 3;
/** Visual height of the bunting band above its underside. */
export const BUNTING_THICK = 1.5;

/** Draw height of the hero art in metres (1.4x the old 2.25 m figure). */
export const HERO_DRAW_H = 3.73;
/** Baseline (feet) row in the hero SVG, as a fraction of its height. */
export const HERO_ORIGIN_Y = 350 / 360;
/** Drawn size of the gold book including its glow, metres. */
export const BOOK_DRAW = 1.35;
/** Background village strip: drawn height (m) and SVG aspect ratio. */
export const BG_TILE_H = 2.4;
export const BG_TILE_ASPECT = 640 / 120;

export const BOOK = {
  size: 0.6,
  /** Minimum seconds between two books (the contract), plus a small buffer. */
  minGap: 2,
  /** Extra spacing so frame rounding can never dip under 2 s. */
  gapBuffer: 0.15,
  /** Chance that a wave carries a book at all. */
  chance: 0.62,
  /** Book height above the ground (bottom edge). */
  minY: 0.9,
  maxY: 2.0,
  /** Hitbox as a fraction of the drawn size (forgiving). */
  hitFrac: 0.9,
} as const;

/** AI helper orb: gives one shield, never any score. */
export const AI_ORB = {
  /** Collider size in metres. */
  size: 0.7,
  /** Bottom edge above the ground (metres): floats at chest height. */
  y: 1.15,
  /** Drawn size including the glow, metres. */
  draw: 1.35,
  /** Hitbox as a fraction of the size (forgiving). */
  hitFrac: 0.9,
  /** Seconds into a run when the first orb appears. */
  firstDelay: 15,
  /** Rough seconds between orbs after that (about every 25 s). */
  interval: 25,
} as const;

export const SPAWN = {
  /** Gap (seconds) between waves, slowly tightening with progress. */
  gapMin: 0.9,
  gapMax: 1.4,
  /** Horizontal room the planner may use for one wave, in seconds of travel. */
  room: 2.2,
  /** First wave appears after this many seconds. */
  firstDelay: 1.5,
  /** How far (seconds of travel) ahead of the runner the world is planned. */
  lookahead: 10,
} as const;

/** How the player's figure is drawn. */
export const ART = {
  /** Scenery tiles overlap by this fraction of their period (no seams). */
  tileOverlap: 0.06,
} as const;

export const COLORS = {
  /** Pale soft blue sky, cream near the horizon, very low contrast. */
  sky: 0xdcecf6,
  skyLow: 0xf3f0e4,
  skyHorizon: 0xfaf4e4,
  cloud: 0xf7fbff,
  hillFar: 0xcfe3e9,
  hillNear: 0xc4dbd5,
  ground: 0xf2ead7,
  groundLine: 0x1f3329,
  /** Backdrop silhouettes: pale, never red/dark/gold. */
  bgVillage: 0xd3e4ee,
  /** Hero and obstacles use thick dark outlines. */
  ink: 0x17231c,
  obstacleInk: 0x241010,
  green: 0x2e7d32,
  greenDark: 0x1b5e20,
  red: 0xc62828,
  redDark: 0x8e1b1b,
  cream: 0xfff4de,
  creamDark: 0xeadfc6,
  gold: 0xffc400,
  cyan: 0x00d5e8,
  trunk: 0x7a4e2d,
  leaf: 0x3e8e41,
  leafDark: 0x2c6c30,
  water: 0x5c9fc4,
} as const;
