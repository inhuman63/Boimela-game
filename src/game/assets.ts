/**
 * Flat SVG art made for this game (see src/game/assets/). Vite turns each
 * import into a URL; Phaser rasterises them once at the given size.
 */

import aiOrb from './assets/ai-orb.svg';
import bgVillage from './assets/bg-village.svg';
import book from './assets/book.svg';
import bubble from './assets/bubble.svg';
import controller from './assets/obstacle-controller.svg';
import phone from './assets/obstacle-phone.svg';
import pillow from './assets/obstacle-pillow.svg';
import tv from './assets/obstacle-tv.svg';
import shield from './assets/shield.svg';
import tapHand from './assets/tap-hand.svg';
import heroFall from './assets/hero-fall.svg';
import heroJump from './assets/hero-jump.svg';
import heroRun1 from './assets/hero-run-1.svg';
import heroRun2 from './assets/hero-run-2.svg';

export const ASSETS = {
  hero_run1: { url: heroRun1, w: 180, h: 360 },
  hero_run2: { url: heroRun2, w: 180, h: 360 },
  hero_jump: { url: heroJump, w: 180, h: 360 },
  hero_fall: { url: heroFall, w: 180, h: 360 },
  book: { url: book, w: 160, h: 160 },
  bubble: { url: bubble, w: 128, h: 128 },
  obstacle_phone: { url: phone, w: 200, h: 200 },
  obstacle_controller: { url: controller, w: 200, h: 200 },
  obstacle_tv: { url: tv, w: 200, h: 200 },
  obstacle_pillow: { url: pillow, w: 200, h: 200 },
  ai_orb: { url: aiOrb, w: 160, h: 160 },
  shield: { url: shield, w: 200, h: 200 },
  tap_hand: { url: tapHand, w: 160, h: 160 },
  bg_village: { url: bgVillage, w: 640, h: 120 },
} as const;

export type AssetKey = keyof typeof ASSETS;
