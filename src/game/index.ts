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
import { RunnerScene, type RunnerSceneOptions } from './scene';

export type RunResult = { distance: number; books: number };

/** Extra optional behaviour for the first run (the contract stays 2 args). */
export interface GameOptions extends RunnerSceneOptions {
  /** Called once when the first-run tap hint has been dismissed. */
  onTapHintDone?: () => void;
}

/** Portrait base resolution (9:16), scaled to fit the host with Scale.FIT. */
const BASE_W = 360;
const BASE_H = Math.round((BASE_W * VIEW_H) / VIEW_W);

/** Imperative Phaser bootstrap, so a restart builds a clean game. */
function buildGame(parent: HTMLElement): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: BASE_W,
    height: BASE_H,
    backgroundColor: `#${COLORS.sky.toString(16).padStart(6, '0')}`,
    input: { activePointers: 2 },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      parent,
      width: BASE_W,
      height: BASE_H,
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

export function startGame(
  parent: HTMLElement,
  onGameOver: (r: RunResult) => void,
  options: GameOptions = {},
): () => void {
  let over = false;
  let destroyed = false;
  let game: Phaser.Game | null = null;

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
    onTapHintDone: () => options.onTapHintDone?.(),
  };

  game = buildGame(parent);
  game.scene.add(
    'runner',
    new RunnerScene(hooks, { tapHint: options.tapHint }),
    true,
  );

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
