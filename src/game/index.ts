/**
 * Public game API (the contract in PLAN.md):
 *
 *   export function startGame(
 *     parent: HTMLElement,
 *     onGameOver: (r: RunResult) => void
 *   ): () => void; // returns destroy()
 *
 * The caller creates the run first (start_run) and submits the result from
 * its own onGameOver handler. This module owns nothing else: it never talks
 * to the network, storage or the DOM outside `parent`.
 */

import Phaser from 'phaser';
import { COLORS, VIEW_H, VIEW_W } from './config';
import { RunnerScene } from './scene';

export type RunResult = { distance: number; books: number };

/** Imperative Phaser bootstrap, so a restart builds a clean game. */
function buildGame(parent: HTMLElement): Phaser.Game {
  const parentWidth = Math.max(1, parent.clientWidth);
  const parentHeight = Math.max(1, parent.clientHeight);

  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: parentWidth,
    height: parentHeight,
    backgroundColor: `#${COLORS.sky.toString(16).padStart(6, '0')}`,
    input: { activePointers: 2 },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      parent,
      width: VIEW_W * 64,
      height: VIEW_H * 64,
      zoom: Phaser.Scale.NONE,
      autoRound: false,
    },
    // The world is stepped at a fixed 120 Hz from inside the scene, so this
    // frame rate only controls how often pixels are pushed - not the physics.
    fps: { target: 60, forceSetTimeOut: false },
    render: {
      antialias: true,
      pixelArt: false,
      roundPixels: false,
      powerPreference: 'low-power',
    },
    banner: false,
    audio: { noAudio: true },
  });
}

export function startGame(parent: HTMLElement, onGameOver: (r: RunResult) => void): () => void {
  let over = false;
  let destroyed = false;
  let game: Phaser.Game | null = null;

  // Size of the real (CSS) area the game fills: Scale.FIT renders into a
  // canvas of its own size, so screen-space UI is laid out in these pixels.
  const parentSize = {
    width: Math.max(1, parent.clientWidth),
    height: Math.max(1, parent.clientHeight),
  };

  const hooks = {
    onGameOver: (distance: number, books: number) => {
      // Exactly once, and always whole numbers.
      if (over) return;
      over = true;
      onGameOver({
        distance: Number.isFinite(distance) ? Math.max(0, Math.round(distance)) : 0,
        books: Number.isFinite(books) ? Math.max(0, Math.round(books)) : 0,
      });
    },
  };

  game = buildGame(parent);
  game.scene.add('runner', new RunnerScene({ ...hooks, parentSize }), true);

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    const g = game;
    game = null;
    if (!g) return;
    try {
      g.destroy(true);
    } catch {
      // Phaser can throw while tearing down a half-started game; nothing to do.
    }
  };

  return destroy;
}
