/**
 * The runner and the village behind them. Everything here is drawn in code
 * with plain Phaser Graphics - no image assets - and kept cheap for low-end
 * Android phones: each layer only redraws when the world has scrolled far
 * enough for a new tile of the pattern to appear.
 */

import Phaser from 'phaser';
import { CAM, COLORS, PLAYER, VIEW_W } from './config';

/** Fraction of the runner's collider occupied by the drawn sprite. */

// ---------------------------------------------------------------------------
// Static layer: sky, sun, hills, ground.
// ---------------------------------------------------------------------------

/**
 * Static layer: sky, sun, hills, ground. Redrawn only when the visible world
 * scrolls (its width is part of the key); `left` is the world x of the left
 * edge of the screen and `width` the visible width in metres.
 */
export function drawBackdrop(g: Phaser.GameObjects.Graphics, _groundY: number, left: number, width: number): void {
  g.clear();
  const TOP = CAM.skyHeight + 1; // a metre of sky above the top of the frame
  const w = Math.max(width, VIEW_W) + 4;
  const x0 = left - 2;
  // Cream sky with a warm band just above the horizon.
  g.fillStyle(COLORS.sky, 1);
  g.fillRect(x0, -TOP, w, TOP + 1);
  g.fillStyle(COLORS.skyBand, 0.6);
  g.fillRect(x0, 1.5, w, CAM.skyHeight - 1.5);

  // Sun, high in the sky.
  const sunY = CAM.skyHeight - 1.7;
  g.fillStyle(COLORS.sun, 0.32);
  g.fillCircle(x0 + w * 0.7, sunY, 1.5);
  g.fillStyle(COLORS.sun, 0.9);
  g.fillCircle(x0 + w * 0.7, sunY, 0.95);

  // Far and near hills repeating along the visible span.
  const repeat = 9.6;
  const first = Math.floor(x0 / repeat) - 1;
  const last = Math.ceil((x0 + w) / repeat) + 1;
  g.fillStyle(COLORS.hillFar, 1);
  for (let i = first; i <= last; i++) {
    g.fillEllipse(i * repeat + 2, -1.4, 9.4, 4.2);
    g.fillEllipse(i * repeat + 6.6, -1.4, 6.2, 3.0);
  }
  g.fillStyle(COLORS.hillNear, 1);
  for (let i = first; i <= last; i++) {
    g.fillEllipse(i * repeat + 5, -1.1, 10.4, 3.4);
  }

  // Soil below the ground surface, with pebbles.
  g.fillStyle(COLORS.soil, 1);
  g.fillRect(x0, 0, w, CAM.groundAboveBottom + 0.5);
  g.fillStyle(COLORS.soilDark, 1);
  const pebbles = Math.floor(w / 1.3);
  for (let i = 0; i < pebbles; i++) {
    g.fillCircle(x0 + 0.6 + i * 1.3, -0.55 - (i % 3) * 0.3, 0.09);
  }
  // Grass edge on top of the soil.
  g.fillStyle(COLORS.grass, 1);
  g.fillRect(x0, -0.34, w, 0.34);
  g.fillStyle(COLORS.grassDark, 1);
  g.fillRect(x0, -0.06, w, 0.06);
}

// ---------------------------------------------------------------------------
// Scrolling village tiles.
// ---------------------------------------------------------------------------

/**
 * Background scenery is drawn in a Graphics of its own, given the world x
 * (`left`) of the visible left edge, so it only covers what is on screen.
 */
export function drawFarTile(g: Phaser.GameObjects.Graphics, ox: number, gy: number): void {
  // Two groups per tile, offset so the pattern reads as a village.
  const trees = [
    [0.6, 3.0],
    [3.4, 3.8],
    [7.7, 2.7],
    [9.5, 3.5],
  ] as const;
  for (const [x, h] of trees) {
    const base = gy - 0.4;
    g.fillStyle(COLORS.trunk, 1);
    g.fillRect(ox + x - 0.12, base - h * 0.4, 0.24, h * 0.4);
    g.fillStyle(COLORS.leafDark, 1);
    g.fillCircle(ox + x, base - h * 0.62, h * 0.4);
    g.fillStyle(COLORS.leaf, 1);
    g.fillCircle(ox + x - h * 0.12, base - h * 0.78, h * 0.26);
  }
  const roofs = [
    [2.0, 1.9],
    [5.9, 1.6],
    [8.7, 2.0],
  ] as const;
  for (const [x, h] of roofs) {
    const base = gy - 0.4;
    g.fillStyle(COLORS.creamDark, 1);
    g.fillRect(ox + x - 0.95, base - h, 1.9, h);
    g.fillStyle(COLORS.red, 0.9);
    g.fillTriangle(ox + x - 1.15, base - h, ox + x + 1.15, base - h, ox + x, base - h - 0.8);
    g.fillStyle(COLORS.ink, 0.55);
    g.fillRect(ox + x - 0.22, base - h * 0.6, 0.44, h * 0.6);
  }
}

/** Near scenery: green shanties, ponds, bushes. */
export function drawNearTile(g: Phaser.GameObjects.Graphics, ox: number, gy: number): void {
  const PERIOD = 11;
  // The tile is drawn twice, half a period apart: the pattern repeats every
  // half tile, so the seam (and any missing piece of a shanty) never shows
  // enough to notice while the ground scrolls past.
  for (const base of [0, PERIOD / 2]) {
    drawShanties(g, ox + base, gy);
  }
}

function drawShanties(g: Phaser.GameObjects.Graphics, ox: number, gy: number): void {
  // Shanty 1: a green hut with a red tin roof.
  const s1 = ox + 0.7;
  const b1 = gy - 0.2;
  g.fillStyle(COLORS.greenDark, 1);
  g.fillRect(s1, b1 - 1.9, 2.6, 1.9);
  g.fillStyle(COLORS.green, 1);
  g.fillRect(s1 + 0.2, b1 - 1.74, 2.2, 1.6);
  g.fillStyle(COLORS.red, 1);
  g.fillTriangle(s1 - 0.28, b1 - 1.9, s1 + 2.88, b1 - 1.9, s1 + 1.3, b1 - 3.2);
  g.fillStyle(COLORS.redDark, 1);
  g.fillRect(s1 - 0.28, b1 - 1.98, 3.16, 0.14);
  g.fillStyle(COLORS.cream, 1);
  g.fillRect(s1 + 1.02, b1 - 1.2, 0.62, 0.86);
  g.fillStyle(COLORS.ink, 0.35);
  g.fillRect(s1 + 1.12, b1 - 1.08, 0.42, 0.62);

  // Pond with a boat.
  const px = ox + 5.1;
  g.fillStyle(COLORS.water, 0.85);
  g.fillEllipse(px, b1, 3.4, 0.9);
  g.fillStyle(COLORS.water, 0.5);
  g.fillEllipse(px + 0.35, b1 + 0.12, 2.2, 0.42);
  g.fillStyle(COLORS.trunk, 1);
  g.fillRect(px - 0.6, b1 - 0.36, 1.2, 0.1);
  g.fillStyle(COLORS.cream, 1);
  g.fillTriangle(px - 0.5, b1 - 0.4, px + 0.5, b1 - 0.4, px - 0.03, b1 - 1.05);

  // Shanty 2: a cream hut with a red roof.
  const s2 = ox + 8.0;
  g.fillStyle(COLORS.creamDark, 1);
  g.fillRect(s2, b1 - 1.65, 1.8, 1.65);
  g.fillStyle(COLORS.red, 1);
  g.fillRect(s2 - 0.22, b1 - 1.9, 2.24, 0.36);
  g.fillStyle(COLORS.ink, 0.45);
  g.fillRect(s2 + 0.62, b1 - 1.0, 0.56, 1.0);
  g.fillStyle(COLORS.cream, 1);
  g.fillRect(s2 + 0.72, b1 - 0.88, 0.36, 0.5);

  // Bushes and a lamp post.
  g.fillStyle(COLORS.leafDark, 1);
  g.fillCircle(ox + 6.7, b1 - 0.22, 0.5);
  g.fillCircle(ox + 7.3, b1 - 0.34, 0.42);
  g.fillStyle(COLORS.leaf, 1);
  g.fillCircle(ox + 6.92, b1 - 0.46, 0.36);
  g.fillStyle(COLORS.trunk, 1);
  g.fillRect(ox + 3.95, b1 - 2.6, 0.12, 2.6);
  g.fillStyle(COLORS.sun, 0.95);
  g.fillCircle(ox + 4.01, b1 - 2.72, 0.2);
}

/** Grass tufts, small flowers and stripes that make the speed readable. */
export function drawDetailTile(g: Phaser.GameObjects.Graphics, ox: number, gy: number): void {
  const top = gy - 0.34;
  const STRIDE = 1.6;
  // Drawn at every stride, so the tiles line up seamlessly.
  for (let x = ox; x < ox + 11; x += STRIDE) {
    g.fillStyle(COLORS.grassDark, 1);
    g.fillTriangle(x + 0.3, top, x + 0.46, top, x + 0.38, top - 0.34);
    g.fillTriangle(x + 0.52, top, x + 0.72, top, x + 0.78, top - 0.26);
    g.fillStyle(COLORS.grassLight, 1);
    g.fillTriangle(x + 0.86, top, x + 0.98, top, x + 0.94, top - 0.2);
    // A red flower and a cream one.
    g.fillStyle(COLORS.red, 0.95);
    g.fillCircle(x + 0.62, top - 0.22, 0.07);
    g.fillStyle(COLORS.sun, 0.95);
    g.fillCircle(x + 1.2, top - 0.16, 0.06);
  }
}

// ---------------------------------------------------------------------------
// Entities.
// ---------------------------------------------------------------------------

export interface RunnerPose {
  x: number;
  /** Feet position above the ground. */
  feet: number;
  runPhase: number;
  airborne: boolean;
  falling: boolean;
  squash: number;
  /** Seconds since the last landing (drives the puff particles). */
  sinceLand: number;
}

/**
 * The player: a reader running to the book fair, scarf trailing, satchel of
 * books. Drawn about (pose.x, pose.feet) inside PLAYER.w x PLAYER.h; +y is up.
 */
export function drawRunner(g: Phaser.GameObjects.Graphics, pose: RunnerPose): void {
  const { w, h } = PLAYER;
  const cx = pose.x;
  const feet = pose.feet;
  const squash = 1 - 0.16 * pose.squash;
  const bodyH = h * squash;
  const bodyW = w * (1 + 0.1 * pose.squash);
  const headR = bodyH * 0.17;
  const hipY = feet + bodyH * 0.42;
  const shoulderY = feet + bodyH * 0.74;
  const stride = Math.sin(pose.runPhase);

  // Shadow on the ground below.
  const airHeight = Math.max(0, feet);
  g.fillStyle(COLORS.ink, 0.2 * Math.max(0, 1 - airHeight / 3.4));
  g.fillEllipse(cx, 0.02, bodyW * 1.1, Math.max(0.06, 0.14 * (1 - airHeight / 8)));

  // Legs: cream trousers, red shoes; a run cycle on the ground, tucked in air.
  const legSpread = pose.airborne ? 0.16 : 0.1;
  const swing = pose.airborne ? 0.22 : stride * 0.3;
  for (const side of [-1, 1]) {
    const footX = cx + side * legSpread + swing * side * 1.2;
    const footY = feet + (pose.airborne ? 0.14 + (side > 0 ? 0.16 : 0) : Math.max(0, side * stride) * 0.1);
    g.fillStyle(COLORS.cream, 1);
    g.fillRoundedRect(Math.min(cx + side * legSpread * 0.5, footX) - 0.07, footY, Math.abs(footX - (cx + side * legSpread * 0.5)) + 0.14, hipY - footY, 0.06);
    g.fillStyle(COLORS.red, 1);
    g.fillRoundedRect(footX - 0.13, footY, 0.28, 0.11, 0.04);
  }

  // Torso: green kurta, leaning forward a little.
  g.fillStyle(COLORS.green, 1);
  g.fillRoundedRect(cx - bodyW * 0.3, hipY - 0.05, bodyW * 0.6, shoulderY - hipY + 0.12, 0.1);
  g.fillStyle(COLORS.greenDark, 1);
  g.fillRect(cx - bodyW * 0.3, hipY + 0.12, bodyW * 0.6, 0.06);

  // Satchel of books on the back, and its strap.
  g.fillStyle(COLORS.ink, 1);
  g.fillRect(cx - bodyW * 0.3, hipY + 0.05, bodyW * 0.6, 0.04);
  g.fillStyle(COLORS.red, 1);
  g.fillRoundedRect(cx - bodyW * 0.52, hipY + 0.12, bodyW * 0.3, bodyH * 0.24, 0.05);
  g.fillStyle(COLORS.cream, 1);
  g.fillRect(cx - bodyW * 0.46, hipY + bodyH * 0.26, bodyW * 0.18, 0.05);

  // Arms: swinging opposite the legs on the ground, raised in the air.
  g.fillStyle(0xc98a5e, 1);
  if (pose.airborne) {
    g.fillRect(cx - bodyW * 0.34, shoulderY - 0.02, 0.11, 0.34);
    g.fillRect(cx + bodyW * 0.24, shoulderY - 0.02, 0.11, 0.34);
  } else {
    const arm = stride * 0.26;
    g.fillRect(cx + bodyW * 0.2, shoulderY - 0.3 + arm, 0.11, 0.32);
    g.fillRect(cx - bodyW * 0.3, shoulderY - 0.3 - arm, 0.11, 0.32);
  }

  // Head: skin, a red cap, an eye, and a scarf streaming behind.
  const headY = shoulderY + headR * 1.05;
  const scarf = pose.airborne ? 0.55 : 0.3 + 0.16 * Math.sin(pose.runPhase * 0.9);
  g.fillStyle(COLORS.red, 1);
  g.fillTriangle(
    cx - headR * 0.2,
    shoulderY + headR * 0.7,
    cx - headR * 3.0,
    shoulderY + headR * (0.7 + scarf * 2),
    cx - headR * 0.4,
    shoulderY + headR * 1.1,
  );
  g.fillStyle(COLORS.red, 1);
  g.fillRect(cx - headR, shoulderY + headR * 0.65, headR * 1.9, headR * 0.36);
  g.fillStyle(0xd99a6c, 1);
  g.fillCircle(cx + headR * 0.15, headY, headR);
  g.fillStyle(COLORS.cream, 1);
  g.fillEllipse(cx + headR * 0.15, headY + headR * 0.66, headR * 2.0, headR * 0.62);
  g.fillStyle(COLORS.ink, 1);
  g.fillCircle(cx + headR * 0.62, headY + headR * 0.12, headR * 0.13);

  // Landing dust.
  if (pose.sinceLand < 0.28 && !pose.airborne) {
    const a = 1 - pose.sinceLand / 0.28;
    g.fillStyle(COLORS.cream, 0.8 * a);
    const r = 0.1 + pose.sinceLand * 1.2;
    g.fillCircle(cx - 0.3 - pose.sinceLand, 0.12, r * 0.7);
    g.fillCircle(cx + 0.32 + pose.sinceLand, 0.1, r * 0.6);
  }
}

/** A red-brick wall with cream mortar, a constant obstacle. */
export function drawWall(
  g: Phaser.GameObjects.Graphics,
  x: number,
  width: number,
  top: number,
): void {
  g.clear();
  g.fillStyle(COLORS.redDark, 1);
  g.fillRect(x, 0, width, top);
  g.fillStyle(COLORS.red, 1);
  const rows = Math.max(1, Math.round(top / 0.32));
  for (let r = 0; r < rows; r++) {
    const y = (r * top) / rows;
    const hh = top / rows;
    const offset = r % 2 === 0 ? 0 : 0.28;
    for (let bx = offset; bx < width; bx += 0.56) {
      const bw = Math.min(0.5, width - bx);
      if (bw <= 0.06) break;
      g.fillRect(x + bx + 0.03, y + hh * 0.12, bw - 0.06, hh * 0.76);
    }
  }
  g.fillStyle(COLORS.cream, 1);
  g.fillRect(x - 0.04, top - 0.1, width + 0.08, 0.1);
  g.fillStyle(COLORS.grassDark, 1);
  g.fillRect(x - 0.06, -0.05, width + 0.12, 0.24);
}

/** Festive red bunting you must not jump into. */
export function drawBunting(
  g: Phaser.GameObjects.Graphics,
  x: number,
  width: number,
  bottom: number,
  spans: number,
): void {
  g.clear();
  const spanCount = Math.max(1, spans);
  const spanW = width / spanCount;
  const sag = 0.2;
  // Underside as a gentle series of sags, one per span.
  for (let s = 0; s < spanCount; s++) {
    const x0 = x + s * spanW;
    const steps = 6;
    g.lineStyle(0.05, COLORS.redDark, 0.95);
    let px = x0;
    let py = bottom;
    for (let i = 1; i <= steps; i++) {
      const t = (2 * i) / steps - 1; // -1 .. 1
      const px2 = x0 + (spanW * i) / steps;
      const py2 = bottom + sag * (1 - t * t); // sags *down* from the rope line
      g.lineBetween(px, py, px2, py2);
      px = px2;
      py = py2;
    }
    // Triangular flags hanging from the rope.
    for (let f = 0; f < 4; f++) {
      const fx = x0 + ((f + 0.5) * spanW) / 4;
      const t = (fx - (x0 + spanW / 2)) / (spanW / 2);
      const ropeY = bottom + sag * (1 - t * t);
      const size = Math.min(0.22, spanW / 5);
      g.fillStyle(f % 3 === 0 ? COLORS.green : f % 3 === 1 ? COLORS.red : COLORS.cream, 1);
      g.fillTriangle(fx - size, ropeY, fx + size, ropeY, fx, ropeY + size * 1.6);
    }
  }
  // Warm glow so it reads as festive on a small screen.
  g.fillStyle(COLORS.sun, 0.1);
  g.fillRect(x, bottom, width, 0.5);
}

/** A small book (cream page stack, red cover, gold spine). */
export function drawBook(g: Phaser.GameObjects.Graphics, cx: number, bottom: number, size: number): void {
  const s = size;
  g.fillStyle(COLORS.cream, 1);
  g.fillRoundedRect(cx - s / 2, bottom, s, s * 0.85, 0.07);
  g.fillStyle(COLORS.red, 1);
  g.fillRect(cx - s / 2, bottom + s * 0.62, s, s * 0.23);
  g.fillStyle(COLORS.creamDark, 1);
  g.fillRect(cx - s / 2 + s * 0.16, bottom + s * 0.12, s * 0.62, s * 0.06);
  g.fillRect(cx - s / 2 + s * 0.16, bottom + s * 0.32, s * 0.62, s * 0.06);
  g.fillStyle(COLORS.sun, 1);
  g.fillRect(cx - s * 0.42, bottom + s * 0.1, s * 0.1, s * 0.72);
  g.lineStyle(0.03, COLORS.ink, 0.5);
  g.strokeRoundedRect(cx - s / 2, bottom, s, s * 0.85, 0.07);
}
