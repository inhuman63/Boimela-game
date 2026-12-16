/**
 * Screen-space backdrop for the runner: pale, low-contrast sky, soft hills,
 * cream ground and a clear dark ground line. Everything recognisable (hero,
 * books, obstacles, background village) lives in SVG files under assets/.
 */

import Phaser from 'phaser';
import { COLORS } from './config';

/**
 * Paint the static backdrop in canvas pixels. `stageY` is the ground line
 * (where the hero's feet touch), `w` and `h` the canvas size.
 */
export function drawBackdrop(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  stageY: number,
): void {
  g.clear();

  // Soft blue sky, warming to cream near the horizon (three flat bands).
  g.fillStyle(COLORS.sky, 1);
  g.fillRect(0, 0, w, stageY);
  g.fillStyle(COLORS.skyLow, 1);
  g.fillRect(0, stageY - 170, w, 170);
  g.fillStyle(COLORS.skyHorizon, 1);
  g.fillRect(0, stageY - 70, w, 70);

  // A few very pale clouds high in the sky.
  g.fillStyle(COLORS.cloud, 0.9);
  const clouds: Array<[number, number, number]> = [
    [w * 0.18, stageY - 330, 1.0],
    [w * 0.74, stageY - 260, 0.85],
    [w * 0.46, stageY - 400, 0.7],
  ];
  for (const [cx, cy, s] of clouds) {
    g.fillEllipse(cx, cy, 96 * s, 30 * s);
    g.fillEllipse(cx - 26 * s, cy + 4 * s, 54 * s, 24 * s);
    g.fillEllipse(cx + 30 * s, cy + 5 * s, 50 * s, 22 * s);
  }

  // Two layers of soft pale hills rising from the ground line.
  g.fillStyle(COLORS.hillFar, 1);
  g.fillEllipse(w * 0.2, stageY + 34, w * 0.9, 118);
  g.fillEllipse(w * 0.72, stageY + 30, w * 1.0, 104);
  g.fillEllipse(w * 1.05, stageY + 40, w * 0.8, 120);
  g.fillStyle(COLORS.hillNear, 1);
  g.fillEllipse(w * 0.46, stageY + 36, w * 0.95, 82);
  g.fillEllipse(w * 0.96, stageY + 34, w * 0.8, 76);

  // Ground below the dark line.
  g.fillStyle(COLORS.ground, 1);
  g.fillRect(0, stageY, w, Math.max(0, h - stageY));
}
