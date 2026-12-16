/**
 * The endless runner scene.
 *
 * Why it plays the same on a cheap phone and a laptop:
 * - The world is simulated in metres on a fixed 120 Hz step (an accumulator
 *   driven by the frame delta), so the jump, the speed ramp and collisions
 *   never depend on the frame rate. A stalled frame is capped so the runner
 *   can never be teleported through an obstacle.
 * - The camera zooms to fit the container width; the runner sits at a fixed
 *   screen x and the world scrolls past in metres.
 * - Entities are flat SVG images from assets/ (no downloaded art); the
 *   background is a pale screen-space backdrop plus a low-contrast village
 *   strip that scrolls slower than the playfield.
 */

import Phaser from 'phaser';
import {
  ASSETS,
  type AssetKey,
} from './assets';
import { drawBackdrop } from './art';
import {
  AI_ORB,
  BG_TILE_ASPECT,
  BG_TILE_H,
  BOOK,
  BOOK_DRAW,
  BUNTING_THICK,
  CAM,
  COLORS,
  HERO_DRAW_H,
  HERO_ORIGIN_Y,
  MAX_SPEED,
  PLAYER,
  RUNNER_X,
  SPAWN,
  SPEED_RAMP,
  START_SPEED,
  VIEW_W,
} from './config';
import { createVertical, stepVertical, tryJump, type VerticalState } from './vertical';
import { createSpawner, planWave, spawnDelay, waveGap, type Wave } from './spawner';

/** Simulation step, seconds. */
const STEP = 1 / 120;
/** Never simulate more than this much time in one frame (a stalled tab). */
const MAX_FRAME_DT = 160 / 1000;
/** The sprite's feet sit a hair above the collider so it reads as standing. */
const FOOT_OFFSET = -0.06;
/** Horizontal collider half width, shared by the game and the solver. */
const HW = PLAYER.w / 2;
/** Minimum visible width in metres. */
const MIN_VIEW_W = 12.5;
/** Parallax factor of the pale background village strip. */
const BG_PARALLAX = 0.45;
/** Number of background strip copies (covers the 360 px base width). */
const BG_COPIES = 3;
/** Depth order of the scene layers. */
const DEPTH = {
  backdrop: 0,
  bgVillage: 1,
  ground: 2,
  wall: 3,
  bunting: 4,
  book: 5,
  shield: 6,
  hero: 7,
  fx: 8,
  hud: 50,
  hudText: 51,
  flash: 55,
  pause: 60,
} as const;
const FONT = '"Noto Sans Bengali", "Hind Siliguri", system-ui, sans-serif';

interface WallView {
  x: number;
  width: number;
  top: number;
  img: Phaser.GameObjects.Image;
}

interface BuntingView {
  x: number;
  width: number;
  bottom: number;
  spans: number;
  rope: Phaser.GameObjects.Graphics;
  bubbles: Phaser.GameObjects.Image[];
}

interface BookView {
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
  taken: boolean;
}

interface AiView {
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
  taken: boolean;
}

/** Extra world distance (m) the shield keeps protecting past an obstacle. */
const SHIELD_MARGIN = 0.15;

export interface RunnerSceneHooks {
  /** Called exactly once per run, with whole metres and whole books. */
  onGameOver: (distance: number, books: number) => void;
  /** Called once when the first-run tap hint has been dismissed. */
  onTapHintDone?: () => void;
}

export interface RunnerSceneOptions {
  /** First run: pause as the first obstacle approaches and show a tap hint. */
  tapHint?: boolean;
}

/** Distance (m) before the first obstacle at which the tap hint pauses the run. */
const HINT_TRIGGER = 3.4;

export class RunnerScene extends Phaser.Scene {
  private readonly hooks: RunnerSceneHooks;
  private readonly options: RunnerSceneOptions;

  /** World x of the runner's centre, metres. */
  private worldX = 0;
  /** Seconds of simulated running time (drives the speed and animations). */
  private runTime = 0;
  private books = 0;
  private over = false;
  private paused = false;

  private vertical: VerticalState = createVertical();
  private accumulator = 0;

  private spawner = createSpawner(1);
  private planCursor = 0;
  private lastBookX = Number.NEGATIVE_INFINITY;

  private walls: WallView[] = [];
  private bunting: BuntingView[] = [];
  private bookViews: BookView[] = [];
  private aiViews: AiView[] = [];

  /** AI shield state: at most one shield, absorbs one hit. */
  private shielded = false;
  /** World x until which the runner stays invulnerable after a shield break. */
  private invulnUntilX = -1;
  /** Run time (s) at which the next AI orb may appear. */
  private nextAiAt: number = AI_ORB.firstDelay;
  private shieldRing!: Phaser.GameObjects.Image;
  private aiToast: Phaser.GameObjects.Text | null = null;

  private backdropG!: Phaser.GameObjects.Graphics;
  private groundG!: Phaser.GameObjects.Graphics;
  private bgStrip: Phaser.GameObjects.Image[] = [];
  private hero!: Phaser.GameObjects.Image;
  private heroShadow!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private hudText!: Phaser.GameObjects.Text;
  private pauseOverlay!: Phaser.GameObjects.Container;
  private pauseShade!: Phaser.GameObjects.Rectangle;
  private hintOverlay!: Phaser.GameObjects.Container;
  private hintShade!: Phaser.GameObjects.Rectangle;
  private hintHand!: Phaser.GameObjects.Image;

  /** First-run tutorial hint state. */
  private tapHintPending = false;
  private tapHintShown = false;
  private hintActive = false;
  private hintNotified = false;

  /** Small first-appearance labels above the first obstacle / book / AI. */
  private labeledObstacle = false;
  private labeledBook = false;
  private labeledAi = false;
  private obstacleLabel: {
    text: Phaser.GameObjects.Text;
    wall?: WallView;
    bunting?: BuntingView;
  } | null = null;
  private bookLabel: { text: Phaser.GameObjects.Text; book: BookView } | null = null;
  private aiLabel: { text: Phaser.GameObjects.Text; orb: AiView } | null = null;

  /** Visible world width in metres (>= MIN_VIEW_W). */
  private viewW = VIEW_W;
  /** World x of the left edge of the visible world. */
  private viewLeft = 0;
  /** Screen pixels per metre. */
  private zoom = 1;
  /** Screen y of the ground surface. */
  private stageY = 0;

  private readonly onResize = () => this.layout();
  private readonly onVisibility = () => {
    if (document.hidden) this.setPaused(true);
  };

  constructor(hooks: RunnerSceneHooks, options: RunnerSceneOptions = {}) {
    super('runner');
    this.hooks = hooks;
    this.options = options;
  }

  preload(): void {
    for (const key of Object.keys(ASSETS) as AssetKey[]) {
      const a = ASSETS[key];
      this.load.svg(key, a.url, { width: a.w, height: a.h });
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.sky);
    this.walls = [];
    this.bunting = [];
    this.bookViews = [];
    this.aiViews = [];
    this.over = false;
    this.paused = false;
    this.accumulator = 0;
    this.shielded = false;
    this.invulnUntilX = -1;
    this.nextAiAt = AI_ORB.firstDelay;
    this.aiToast = null;
    this.viewLeft = 0;
    this.worldX = 0;
    this.runTime = 0;
    this.books = 0;
    this.lastBookX = Number.NEGATIVE_INFINITY;
    this.vertical = createVertical();
    this.spawner = createSpawner((Date.now() & 0x7fffffff) | 1);
    // A little after the first moment of life: the player gets to see the
    // scene before the first obstacle scrolls in.
    this.planCursor = spawnDelay(this.spawner.rng) * START_SPEED;
    this.tapHintPending = Boolean(this.options.tapHint);
    this.tapHintShown = false;
    this.hintActive = false;
    this.hintNotified = false;
    this.labeledObstacle = false;
    this.labeledBook = false;
    this.labeledAi = false;
    this.obstacleLabel = null;
    this.bookLabel = null;
    this.aiLabel = null;

    // Static pale backdrop (screen space).
    this.backdropG = this.add.graphics().setDepth(DEPTH.backdrop);

    // Low-contrast village strip, scrolling slowly behind the playfield.
    this.bgStrip = [];
    for (let i = 0; i < BG_COPIES; i++) {
      this.bgStrip.push(
        this.add.image(0, 0, 'bg_village').setOrigin(0, 1).setDepth(DEPTH.bgVillage),
      );
    }

    // Ground line and hero shadow.
    this.groundG = this.add.graphics().setDepth(DEPTH.ground);
    this.heroShadow = this.add.graphics().setDepth(DEPTH.ground);

    // Hero (SVG poses).
    this.hero = this.add
      .image(0, 0, 'hero_run1')
      .setOrigin(0.5, HERO_ORIGIN_Y)
      .setDepth(DEPTH.hero);

    // AI shield ring, drawn around the hero while a shield is active.
    this.shieldRing = this.add
      .image(0, 0, 'shield')
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH.shield)
      .setVisible(false);

    // Screen-space UI (not in the world).
    this.hud = this.add.graphics().setDepth(DEPTH.hud);
    this.hudText = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '17px',
        color: '#FFF4DE',
        fontStyle: 'bold',
      })
      .setDepth(DEPTH.hudText);
    this.pauseOverlay = this.buildPauseOverlay();
    this.hintOverlay = this.buildHintOverlay();

    this.bindInput();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.dispose, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.dispose, this);

    this.layout();
    // Plan the first wave right away and draw the opening screen.
    this.maybePlan();
    this.updateCamera();
    this.updateVisuals();
    this.drawHud();
  }

  // ---------------------------------------------------------------- layout

  private speed(): number {
    return Math.min(MAX_SPEED, START_SPEED + SPEED_RAMP * this.runTime);
  }

  /** Zoom to fit the world, then use spare width to see further. */
  private layout(): void {
    const w = Math.max(1, this.scale.width);
    const h = Math.max(1, this.scale.height);
    const band = CAM.groundAboveBottom + CAM.skyHeight;
    this.zoom = Math.min(h / band, w / MIN_VIEW_W);
    this.viewW = Math.max(MIN_VIEW_W, w / this.zoom);
    // Screen y of the ground surface.
    this.stageY = h - CAM.groundAboveBottom * this.zoom;

    this.backdropG.clear();
    drawBackdrop(this.backdropG, w, h, this.stageY);

    // A clear dark ground line.
    this.groundG.clear();
    this.groundG.fillStyle(COLORS.groundLine, 1);
    this.groundG.fillRect(0, this.stageY - 2.5, w, 5);

    this.updateCamera();
    this.updateVisuals();
    this.drawHud();
    if (this.pauseOverlay) {
      if (this.pauseShade) {
        this.pauseShade.setSize(this.screenWidth(), this.screenHeight());
      }
      this.pauseOverlay.setPosition(this.screenWidth() / 2, this.screenHeight() / 2);
    }
    if (this.hintOverlay) {
      if (this.hintShade) {
        this.hintShade.setSize(this.screenWidth(), this.screenHeight());
      }
      this.positionHintOverlay();
    }
  }

  /** Keep the hint card above the obstacle area so the upcoming obstacle stays visible. */
  private positionHintOverlay(): void {
    const w = this.screenWidth();
    const h = this.screenHeight();
    const y = Math.max(160, Math.min(h * 0.28, this.stageY - 11 * this.zoom));
    this.hintOverlay.setPosition(w / 2, y);
  }

  // ------------------------------------------------------------- scrolling

  /** Left edge of the visible world, in world coordinates. */
  private cameraLeft(): number {
    return this.viewLeft;
  }

  /** Keep the camera on the runner as the world scrolls. */
  private updateCamera(): void {
    // The visible world starts a little left of the runner, so the runner is
    // drawn at RUNNER_X from the left edge, with most of the road ahead.
    this.viewLeft = this.worldX - RUNNER_X;
  }

  /** Screen x of a world x (metres -> canvas pixels). */
  private screenX(worldX: number): number {
    return (worldX - this.viewLeft) * this.zoom;
  }

  /** Screen y of a height above the ground (metres -> canvas pixels). */
  private screenY(height: number): number {
    return this.stageY - height * this.zoom;
  }

  // ----------------------------------------------------------------- spawn

  private maybePlan(): void {
    const speed = this.speed();
    // Plan up to the configured look-ahead, but never further than a little
    // past the right edge: entities appear off-screen and scroll in, so
    // nothing ever pops in mid-air.
    const rightEdge = this.viewLeft + this.viewW + 2;
    const horizon = this.worldX + SPAWN.lookahead * speed;
    let guard = 0;
    while (this.planCursor < horizon && guard++ < 16) {
      const startAhead = Math.max(0, this.planCursor - this.worldX);
      if (this.worldX + startAhead > rightEdge) break;
      // The runner speeds up while approaching, so prove the wave clearable
      // at the highest speed it could have on arrival (with a small buffer).
      const arrivalTime = this.runTime + startAhead / START_SPEED;
      const planSpeed = Math.min(
        MAX_SPEED,
        START_SPEED + SPEED_RAMP * arrivalTime + 1.5,
      );
      const wave = planWave(this.spawner, startAhead, SPAWN.room * planSpeed, planSpeed);
      if (!wave) {
        // Nothing provably fair fitted: leave a gap and try again further on.
        this.planCursor += 2.5;
        continue;
      }
      this.instantiate(wave);
      this.planCursor =
        this.worldX + wave.extent + waveGap(this.spawner.rng, this.spawner.waves) * planSpeed;
    }
  }

  private instantiate(wave: Wave): void {
    for (const w of wave.walls) {
      const key = pickObstacle(w.width, w.top);
      const img = this.add
        .image(0, 0, key)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.wall);
      this.walls.push({ x: this.worldX + w.x, width: w.width, top: w.top, img });
    }
    for (const b of wave.bunting) {
      const rope = this.add.graphics().setDepth(DEPTH.bunting);
      const count = Math.max(2, Math.round(b.width / 0.95));
      const bubbles: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < count; i++) {
        bubbles.push(
          this.add.image(0, 0, 'bubble').setOrigin(0.5, 0.5).setDepth(DEPTH.bunting),
        );
      }
      this.bunting.push({
        x: this.worldX + b.x,
        width: b.width,
        bottom: b.bottom,
        spans: b.spans,
        rope,
        bubbles,
      });
    }
    for (const b of wave.books) {
      const x = this.worldX + b.x;
      // The contract: books at least 2 s apart, measured at top speed so the
      // spacing only ever grows for a real player (who is slower than that).
      if ((x - this.lastBookX) / MAX_SPEED < BOOK.minGap + BOOK.gapBuffer) continue;
      this.lastBookX = x;
      const img = this.add
        .image(0, 0, 'book')
        .setOrigin(0.5, 0.5)
        .setDepth(DEPTH.book);
      this.bookViews.push({ x, y: b.y, img, taken: false });
    }
  }

  /** Place an AI helper orb about every 25 s, never on top of another item. */
  private maybeSpawnAi(): void {
    if (this.runTime < this.nextAiAt) return;
    if (this.shielded) {
      // Max one shield: wait a little and try again later.
      this.nextAiAt = this.runTime + 4;
      return;
    }
    for (const ahead of [10, 9, 8, 7]) {
      const x = this.worldX + ahead;
      if (!this.aiSpotFree(x)) continue;
      const img = this.add
        .image(0, 0, 'ai_orb')
        .setOrigin(0.5, 0.5)
        .setDepth(DEPTH.book);
      this.aiViews.push({ x, y: AI_ORB.y, img, taken: false });
      this.nextAiAt = this.runTime + AI_ORB.interval + (Math.random() * 4 - 2);
      return;
    }
    this.nextAiAt = this.runTime + 0.5;
  }

  /** Keep the orb clear of obstacles and other pickups. */
  private aiSpotFree(x: number): boolean {
    const pad = 2.2;
    for (const w of this.walls) {
      if (w.x - pad < x && x < w.x + w.width + pad) return false;
    }
    for (const b of this.bunting) {
      if (b.x - pad < x && x < b.x + b.width + pad) return false;
    }
    for (const b of this.bookViews) {
      if (Math.abs(b.x - x) < 1.8) return false;
    }
    for (const a of this.aiViews) {
      if (Math.abs(a.x - x) < 2) return false;
    }
    return true;
  }

  // ------------------------------------------------------------- collision

  /**
   * Absorb a hit with the AI shield (or stay safe while already invulnerable
   * just past a broken shield). Returns true when the hit is ignored.
   */
  private absorbHit(obstacleRight: number): boolean {
    // Overlap ends when the runner's centre passes the right edge plus its
    // collider half width, so invulnerability must last at least that long.
    const safeUntil = obstacleRight + HW + SHIELD_MARGIN;
    if (this.worldX < this.invulnUntilX) {
      this.invulnUntilX = Math.max(this.invulnUntilX, safeUntil);
      return true;
    }
    if (!this.shielded) return false;
    this.shielded = false;
    this.invulnUntilX = safeUntil;
    this.breakShieldFx();
    return true;
  }

  private activateShield(): void {
    this.shielded = true;
    this.showAiToast();
  }

  private showAiToast(): void {
    if (this.aiToast) {
      this.tweens.killTweensOf(this.aiToast);
      this.aiToast.destroy();
      this.aiToast = null;
    }
    const w = this.screenWidth();
    const toast = this.add
      .text(w / 2, 56, 'AI সহায়ক: বুঝতে সাহায্য করে, পড়াটা তোমার!', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#043B44',
        backgroundColor: '#D9FBFF',
        padding: { x: 10, y: 6 },
        align: 'center',
        wordWrap: { width: w - 44 },
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hudText);
    this.aiToast = toast;
    this.tweens.add({
      targets: toast,
      alpha: 0,
      delay: 2600,
      duration: 450,
      onComplete: () => {
        if (this.aiToast === toast) this.aiToast = null;
        toast.destroy();
      },
    });
  }

  private breakShieldFx(): void {
    this.shieldRing.setVisible(false);
    const feet = Math.max(-0.06, this.vertical.y + FOOT_OFFSET);
    const size = 4.8 * this.zoom;
    const burst = this.add
      .image(this.screenX(this.worldX), this.screenY(feet + 1.76), 'shield')
      .setDepth(DEPTH.fx)
      .setDisplaySize(size, size);
    this.tweens.add({
      targets: burst,
      scaleX: burst.scaleX * 1.6,
      scaleY: burst.scaleY * 1.6,
      alpha: 0,
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => burst.destroy(),
    });
    this.cameras.main.shake(110, 0.003);
  }

  private collide(): void {
    // `vertical.y` is the feet height above the ground, matching solver.hits.
    const feet = this.vertical.y;
    const head = feet + PLAYER.h;
    for (const w of this.walls) {
      const overlap = Math.abs(w.x + w.width / 2 - this.worldX) < w.width / 2 + HW;
      // The feet must be above the wall top (a hair of forgiveness).
      if (overlap && feet < w.top - 0.05) {
        if (this.absorbHit(w.x + w.width)) continue;
        this.gameOver();
        return;
      }
    }
    for (const b of this.bunting) {
      const overlap = this.worldX + HW > b.x && this.worldX - HW < b.x + b.width;
      // The head must stay below the bunting's underside.
      if (overlap && head > b.bottom) {
        if (this.absorbHit(b.x + b.width)) continue;
        this.gameOver();
        return;
      }
    }
    for (const book of this.bookViews) {
      if (book.taken) continue;
      const half = (BOOK.size * BOOK.hitFrac) / 2;
      const overlapX = Math.abs(book.x - this.worldX) < half + HW;
      const overlapY = feet < book.y + BOOK.size && head > book.y;
      if (overlapX && overlapY) {
        book.taken = true;
        this.books += 1;
        book.img.setVisible(false);
        this.pop(book.x, book.y + BOOK.size / 2);
      }
    }
    for (const orb of this.aiViews) {
      if (orb.taken || this.shielded) continue;
      const half = (AI_ORB.size * AI_ORB.hitFrac) / 2;
      const overlapX = Math.abs(orb.x - this.worldX) < half + HW;
      const overlapY = feet < orb.y + AI_ORB.size && head > orb.y;
      if (overlapX && overlapY) {
        orb.taken = true;
        orb.img.setVisible(false);
        this.activateShield();
      }
    }
  }

  /** "+50" floating up from a collected book (visual only, no score here). */
  private pop(x: number, y: number): void {
    const label = this.add
      .text(this.screenX(x), this.screenY(y), '+50', {
        fontFamily: FONT,
        fontSize: '26px',
        color: '#FFC400',
        stroke: '#3E2A00',
        strokeThickness: 6,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.fx);
    this.tweens.add({
      targets: label,
      y: label.y - 52,
      alpha: 0,
      duration: 700,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  // ------------------------------------------------------------------ loop

  update(_time: number, delta: number): void {
    // Follow the runner before anything is drawn.
    this.updateCamera();
    if (this.over) {
      this.updateVisuals();
      return;
    }
    if (this.hintActive) {
      this.accumulator = 0;
      return;
    }
    if (this.paused) {
      this.accumulator = 0;
      return;
    }
    // First run: pause just before the first wall and ask for a tap.
    if (this.tapHintPending && !this.tapHintShown && this.startTapHint()) {
      return;
    }

    this.accumulator += Math.min(delta / 1000, MAX_FRAME_DT);
    let steps = 0;
    while (this.accumulator >= STEP && steps++ < 32) {
      this.fixedStep(STEP);
      this.accumulator -= STEP;
      if (this.over) break;
    }

    this.updateCamera();
    this.updateVisuals();
    this.drawHud();
  }

  /** Pause for the first-run hint when the first obstacle is close ahead. */
  private startTapHint(): boolean {
    let nearestX = Number.POSITIVE_INFINITY;
    let nearestWidth = 0;
    for (const w of this.walls) {
      if (w.x + w.width <= this.worldX) continue;
      if (w.x < nearestX) {
        nearestX = w.x;
        nearestWidth = w.width;
      }
    }
    for (const b of this.bunting) {
      if (b.x + b.width <= this.worldX) continue;
      if (b.x < nearestX) {
        nearestX = b.x;
        nearestWidth = b.width;
      }
    }
    if (!Number.isFinite(nearestX)) return false;
    const ahead = nearestX - this.worldX;
    if (ahead > HINT_TRIGGER || ahead < -nearestWidth) return false;

    this.hintActive = true;
    this.tapHintShown = true;
    this.accumulator = 0;
    this.positionHintOverlay();
    this.hintOverlay.setVisible(true);
    this.tweens.add({
      targets: this.hintHand,
      scale: { from: 1, to: 1.12 },
      duration: 420,
      yoyo: true,
      repeat: 3,
      ease: 'Sine.easeInOut',
    });
    return true;
  }

  /** The hint tap: hide the hint, resume the run and jump right away. */
  private dismissHintAndJump(): void {
    if (!this.hintActive) return;
    this.hintActive = false;
    this.accumulator = 0;
    this.tweens.killTweensOf(this.hintHand);
    this.hintHand.setScale(1);
    this.hintOverlay.setVisible(false);
    if (!this.hintNotified) {
      this.hintNotified = true;
      this.hooks.onTapHintDone?.();
    }
    tryJump(this.vertical);
  }

  /** Where the runner is on screen, in game pixels (for tests). */
  position(): { x: number; y: number; over: boolean } {
    return {
      x: (this.worldX - this.cameraLeft()) * this.zoom,
      y: this.stageY - (this.vertical.y + FOOT_OFFSET) * this.zoom,
      over: this.over,
    };
  }

  private fixedStep(dt: number): void {
    this.runTime += dt;
    const speed = this.speed();
    this.maybePlan();
    this.maybeSpawnAi();
    // Match solver.simulate: test the collision at the current position and
    // height, then advance vertical motion and world distance by one step.
    this.collide();
    if (this.over) return;
    stepVertical(this.vertical, dt, speed);
    this.worldX += speed * dt;
    this.despawn();
  }

  /** Forget entities that have scrolled off the left of the screen. */
  private despawn(): void {
    const cutoff = this.cameraLeft() - 6;
    if (this.walls.length > 48 && this.walls[0].x < cutoff) {
      this.walls = this.walls.filter((w) => {
        if (w.x >= cutoff) return true;
        w.img.destroy();
        return false;
      });
    }
    if (this.bunting.length > 48 && this.bunting[0].x < cutoff) {
      this.bunting = this.bunting.filter((b) => {
        if (b.x >= cutoff) return true;
        b.rope.destroy();
        for (const bub of b.bubbles) bub.destroy();
        return false;
      });
    }
    if (this.bookViews.length > 48 && this.bookViews[0].x < cutoff) {
      this.bookViews = this.bookViews.filter((b) => {
        if (b.x >= cutoff) return true;
        b.img.destroy();
        return false;
      });
    }
    if (this.aiViews.length > 0 && this.aiViews[0].x < cutoff) {
      this.aiViews = this.aiViews.filter((a) => {
        if (a.x >= cutoff) return true;
        a.img.destroy();
        return false;
      });
    }
  }

  // ------------------------------------------------------------------ art

  private updateVisuals(): void {
    const left = this.cameraLeft();
    const right = left + this.viewW;
    const zoom = this.zoom;

    // Pale background village: slow parallax strip on the horizon.
    const tileH = BG_TILE_H * zoom;
    const tileW = tileH * BG_TILE_ASPECT;
    const scroll = left * zoom * BG_PARALLAX;
    const startX = -(((scroll % tileW) + tileW) % tileW);
    for (let i = 0; i < this.bgStrip.length; i++) {
      const img = this.bgStrip[i];
      const x = startX + i * tileW;
      img.setPosition(x, this.stageY);
      img.setDisplaySize(tileW, tileH);
      img.setVisible(x < this.screenWidth() && x + tileW > 0);
    }

    // Obstacles: drawn to exactly fill their collision box on the ground.
    for (const w of this.walls) {
      const visible = w.x + w.width > left - 1 && w.x < right + 1;
      w.img.setVisible(visible);
      if (visible) {
        w.img.setPosition(this.screenX(w.x + w.width / 2), this.stageY);
        w.img.setDisplaySize(Math.max(1, w.width * zoom), Math.max(1, w.top * zoom));
      }
    }

    // Notification-bubble bunting hanging above the runner's jump apex.
    for (const b of this.bunting) {
      const visible = b.x + b.width > left - 1 && b.x < right + 1;
      b.rope.setVisible(visible);
      for (const bub of b.bubbles) bub.setVisible(visible);
      if (!visible) continue;
      const x0 = this.screenX(b.x);
      const x1 = this.screenX(b.x + b.width);
      const ropeY = this.screenY(b.bottom + BUNTING_THICK - 0.04);
      const g = b.rope;
      g.clear();
      g.lineStyle(3, COLORS.obstacleInk, 0.9);
      g.lineBetween(x0, ropeY, x1, ropeY);
      const n = b.bubbles.length;
      const slot = b.width / n;
      const sizeM = Math.min(0.8, slot * 0.96);
      const sizePx = sizeM * zoom;
      const centerY = this.screenY(b.bottom + 1.45 - sizeM / 2);
      for (let i = 0; i < n; i++) {
        const cx = this.screenX(b.x + slot * (i + 0.5));
        const bub = b.bubbles[i];
        bub.setPosition(cx, centerY);
        bub.setDisplaySize(sizePx, sizePx);
        g.lineStyle(2, COLORS.obstacleInk, 0.85);
        g.lineBetween(cx, ropeY, cx, centerY - sizePx / 2);
      }
    }

    // Gold books: floating and bobbing.
    for (const book of this.bookViews) {
      const visible = !book.taken && book.x > left - 1.5 && book.x < right + 1.5;
      book.img.setVisible(visible);
      if (visible) {
        const bob = Math.sin(this.runTime * 4 + book.x * 1.3) * 0.07;
        book.img.setPosition(
          this.screenX(book.x),
          this.screenY(book.y + BOOK.size / 2 + bob),
        );
        book.img.setDisplaySize(BOOK_DRAW * zoom, BOOK_DRAW * zoom);
      }
    }

    // AI helper orbs: cyan robot, floating and bobbing like the books.
    for (const orb of this.aiViews) {
      const visible = !orb.taken && orb.x > left - 1.5 && orb.x < right + 1.5;
      orb.img.setVisible(visible);
      if (visible) {
        const bob = Math.sin(this.runTime * 3.5 + orb.x * 1.1) * 0.09;
        orb.img.setPosition(
          this.screenX(orb.x),
          this.screenY(orb.y + AI_ORB.size / 2 + bob),
        );
        orb.img.setDisplaySize(AI_ORB.draw * zoom, AI_ORB.draw * zoom);
      }
    }

    this.drawHero();
    this.drawShieldRing();
    this.updateLabels(left, right);
  }

  /** Cyan shield ring around the hero while a shield is active. */
  private drawShieldRing(): void {
    if (!this.shielded) {
      this.shieldRing.setVisible(false);
      return;
    }
    const feet = Math.max(-0.06, this.vertical.y + FOOT_OFFSET);
    const size = 4.8 * this.zoom;
    const pulse = Math.sin(this.runTime * 6);
    this.shieldRing
      .setVisible(true)
      .setPosition(this.screenX(this.worldX), this.screenY(feet + 1.76))
      .setDisplaySize(size * (1 + pulse * 0.04), size * (1 + pulse * 0.04))
      .setAlpha(0.84 + pulse * 0.16);
  }

  /** First-appearance labels ("বাধা", "বই") floating above the item. */
  private updateLabels(left: number, right: number): void {
    if (!this.labeledObstacle) {
      let wall: WallView | undefined;
      for (const w of this.walls) {
        if (w.x + w.width > left && w.x < right) {
          if (!wall || w.x < wall.x) wall = w;
        }
      }
      let bunting: BuntingView | undefined;
      for (const b of this.bunting) {
        if (b.x + b.width > left && b.x < right) {
          if (!bunting || b.x < bunting.x) bunting = b;
        }
      }
      if (wall && (!bunting || wall.x <= bunting.x)) {
        this.labeledObstacle = true;
        this.obstacleLabel = {
          text: this.makeChip('বাধা', '#8E1B1B', '#FFF4DE'),
          wall,
        };
      } else if (bunting) {
        this.labeledObstacle = true;
        this.obstacleLabel = {
          text: this.makeChip('বাধা', '#8E1B1B', '#FFF4DE'),
          bunting,
        };
      }
    }
    if (this.obstacleLabel) {
      const l = this.obstacleLabel;
      if (l.wall) {
        if (l.wall.x + l.wall.width < left - 0.5) {
          l.text.destroy();
          this.obstacleLabel = null;
        } else {
          this.placeChip(
            l.text,
            this.screenX(l.wall.x + l.wall.width / 2),
            this.screenY(l.wall.top) - 22,
          );
        }
      } else if (l.bunting) {
        if (l.bunting.x + l.bunting.width < left - 0.5) {
          l.text.destroy();
          this.obstacleLabel = null;
        } else {
          this.placeChip(
            l.text,
            this.screenX(l.bunting.x + l.bunting.width / 2),
            this.screenY(l.bunting.bottom + BUNTING_THICK) - 22,
          );
        }
      }
    }

    if (!this.labeledBook) {
      let first: BookView | undefined;
      for (const b of this.bookViews) {
        if (b.taken) continue;
        if (b.x > left && b.x < right) {
          if (!first || b.x < first.x) first = b;
        }
      }
      if (first) {
        this.labeledBook = true;
        this.bookLabel = {
          text: this.makeChip('বই', '#6B4300', '#FFE082'),
          book: first,
        };
      }
    }
    if (this.bookLabel) {
      const l = this.bookLabel;
      if (l.book.taken || l.book.x < left - 1) {
        l.text.destroy();
        this.bookLabel = null;
      } else {
        this.placeChip(
          l.text,
          this.screenX(l.book.x),
          this.screenY(l.book.y + BOOK.size + 0.55),
        );
      }
    }

    if (!this.labeledAi) {
      let first: AiView | undefined;
      for (const a of this.aiViews) {
        if (a.taken) continue;
        if (a.x > left && a.x < right) {
          if (!first || a.x < first.x) first = a;
        }
      }
      if (first) {
        this.labeledAi = true;
        this.aiLabel = {
          text: this.makeChip('AI', '#006E78', '#E6FDFF'),
          orb: first,
        };
      }
    }
    if (this.aiLabel) {
      const l = this.aiLabel;
      if (l.orb.taken || l.orb.x < left - 1) {
        l.text.destroy();
        this.aiLabel = null;
      } else {
        this.placeChip(
          l.text,
          this.screenX(l.orb.x),
          this.screenY(l.orb.y + AI_ORB.size + 0.55),
        );
      }
    }
  }

  private makeChip(
    label: string,
    background: string,
    color: string,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, label, {
        fontFamily: FONT,
        fontSize: '15px',
        color,
        backgroundColor: background,
        padding: { x: 8, y: 4 },
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.fx);
  }

  private placeChip(text: Phaser.GameObjects.Text, x: number, y: number): void {
    const w = this.screenWidth();
    text.setPosition(Math.min(w - 34, Math.max(34, x)), Math.max(66, y));
  }

  private drawHero(): void {
    const feet = Math.max(-0.06, this.vertical.y + FOOT_OFFSET);
    const sx = this.screenX(this.worldX);
    const sy = this.screenY(feet);

    let key: AssetKey = 'hero_run1';
    if (this.vertical.phase === 'ground') {
      key = Math.floor(this.runTime * 9) % 2 === 0 ? 'hero_run1' : 'hero_run2';
    } else if (this.vertical.phase === 'fall') {
      key = 'hero_fall';
    } else {
      key = 'hero_jump';
    }
    if (this.hero.texture.key !== key) this.hero.setTexture(key);

    const drawH = HERO_DRAW_H * this.zoom;
    const drawW = drawH * (180 / 360);
    this.hero.setDisplaySize(drawW, drawH);
    this.hero.setPosition(sx, sy);

    // Soft shadow on the ground below the hero (shrinks while airborne).
    const air = Math.max(0, this.vertical.y);
    const g = this.heroShadow;
    g.clear();
    const sw = drawW * 0.62 * Math.max(0.45, 1 - air * 0.1);
    g.fillStyle(COLORS.groundLine, 0.2);
    g.fillEllipse(sx, this.stageY + 3, sw, 7);
  }

  // ------------------------------------------------------------------ HUD

  private drawHud(): void {
    const w = this.screenWidth();
    const pad = 12;
    const barH = 36;
    const bw = Math.min(w - pad * 2, 430);
    const bx = w / 2 - bw / 2;
    const by = 9;

    const dist = Math.floor(this.worldX / 10) * 10;
    const score = dist + this.books * 50;

    const g = this.hud;
    g.clear();
    g.fillStyle(COLORS.greenDark, 0.94);
    g.fillRoundedRect(bx, by, bw, barH, 12);
    // Pause button, right end of the bar.
    g.fillStyle(COLORS.cream, 1);
    g.fillRoundedRect(bx + bw - 40, by + 5, 32, barH - 10, 8);
    g.fillStyle(COLORS.red, 1);
    g.fillRect(bx + bw - 34, by + 12, 5, barH - 24);
    g.fillRect(bx + bw - 26, by + 12, 5, barH - 24);

    this.hudText
      .setPosition(bx + 14, by + 5)
      .setText(`স্কোর ${score}  ·  বই ${this.books}  ·  ${dist} মিটার`);
  }

  // ----------------------------------------------------------------- pause

  private setPaused(next: boolean): void {
    if (this.over || this.paused === next) return;
    this.paused = next;
    this.accumulator = 0;
    this.pauseOverlay.setVisible(next);
    if (next) this.pauseOverlay.setPosition(this.screenWidth() / 2, this.screenHeight() / 2);
  }

  private buildPauseOverlay(): Phaser.GameObjects.Container {
    const w = this.screenWidth();
    const h = this.screenHeight();
    const shade = this.add.rectangle(0, 0, w, h, 0x1b5e20, 0.62).setOrigin(0.5);
    this.pauseShade = shade;
    const panel = this.add.rectangle(0, 0, 280, 168, 0xfff4de, 1).setStrokeStyle(3, 0xc62828);
    const title = this.add
      .text(0, -46, 'বিরতি', { fontFamily: FONT, fontSize: '26px', color: '#1B5E20', fontStyle: 'bold' })
      .setOrigin(0.5);
    const hint = this.add
      .text(0, -10, 'চালিয়ে যেতে স্ক্রিনে আলতো করুন', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#2B221B',
        align: 'center',
        wordWrap: { width: 250 },
      })
      .setOrigin(0.5);
    const resume = this.add.rectangle(0, 46, 190, 46, 0x2e7d32).setStrokeStyle(2, 0x1b5e20);
    const resumeText = this.add
      .text(0, 46, 'চালিয়ে যান ▶', { fontFamily: FONT, fontSize: '18px', color: '#FFF4DE', fontStyle: 'bold' })
      .setOrigin(0.5);
    void resume;
    void resumeText;
    return this.add
      .container(0, 0, [shade, panel, title, hint, resume, resumeText])
      .setDepth(DEPTH.pause)
      .setVisible(false);
  }

  private buildHintOverlay(): Phaser.GameObjects.Container {
    const w = this.screenWidth();
    const h = this.screenHeight();
    const shade = this.add.rectangle(0, 0, w, h, 0x0e2a1a, 0.3).setOrigin(0.5);
    this.hintShade = shade;
    const panel = this.add
      .rectangle(0, -6, 280, 250, 0xfff4de, 1)
      .setStrokeStyle(3, 0x2e7d32);
    const hand = this.add.image(0, -54, 'tap_hand').setDisplaySize(112, 112);
    this.hintHand = hand;
    const title = this.add
      .text(0, 38, 'ট্যাপ করো!', {
        fontFamily: FONT,
        fontSize: '28px',
        color: '#1B5E20',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(0, 76, 'প্রথম বাধা — ট্যাপ করে লাফ দাও', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#2B221B',
        align: 'center',
        wordWrap: { width: 244 },
      })
      .setOrigin(0.5);
    return this.add
      .container(0, 0, [shade, panel, hand, title, sub])
      .setDepth(DEPTH.pause + 1)
      .setVisible(false);
  }

  // ----------------------------------------------------------------- input

  private bindInput(): void {
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (this.over) return;
      if (this.hintActive) {
        this.dismissHintAndJump();
        return;
      }
      if (this.paused) {
        this.setPaused(false);
        return;
      }
      if (this.isPauseButton(p)) {
        this.setPaused(true);
        return;
      }
      this.jump();
    });
    const keys = this.input.keyboard;
    if (keys) {
      keys.on('keydown-SPACE', () => {
        if (this.hintActive) this.dismissHintAndJump();
        else this.jump();
      });
      keys.on('keydown-UP', () => {
        if (this.hintActive) this.dismissHintAndJump();
        else this.jump();
      });
      keys.on('keydown-P', () => {
        if (!this.hintActive) this.setPaused(!this.paused);
      });
      keys.on('keydown-ESC', () => {
        if (!this.hintActive) this.setPaused(!this.paused);
      });
    }
  }

  private isPauseButton(p: Phaser.Input.Pointer): boolean {
    const w = this.screenWidth();
    const bw = Math.min(w - 24, 430);
    const right = w / 2 + bw / 2;
    // Generous target, plus the whole bar's right end.
    return p.x > right - 56 && p.x < w && p.y > 0 && p.y < 56;
  }

  /** Game canvas size in base pixels (Scale.FIT scales the whole canvas). */
  private screenWidth(): number {
    return Math.max(1, this.scale.width);
  }

  private screenHeight(): number {
    return Math.max(1, this.scale.height);
  }

  private jump(): void {
    if (this.over || this.paused || this.hintActive) return;
    // The first tap jumps; a tap in the air jumps again.
    tryJump(this.vertical);
  }

  // -------------------------------------------------------------------- end

  private gameOver(): void {
    if (this.over) return;
    this.over = true;
    this.hintActive = false;
    this.shielded = false;
    this.shieldRing.setVisible(false);
    this.hintOverlay.setVisible(false);
    this.tweens.killTweensOf(this.hintHand);
    this.hintHand.setScale(1);
    // Whole metres and whole books; the UI also rounds defensively.
    const distance = Math.max(0, Math.floor(this.worldX));
    const books = Math.max(0, this.books);
    this.flash();
    // Let the player see the impact before the UI swaps screens.
    this.time.delayedCall(200, () => {
      if (this.scene.isActive()) this.hooks.onGameOver(distance, books);
    });
  }

  private flash(): void {
    this.cameras.main.shake(160, 0.004);
    const overlay = this.add
      .rectangle(
        this.screenWidth() / 2,
        this.screenHeight() / 2,
        this.screenWidth(),
        this.screenHeight(),
        COLORS.red,
        0.32,
      )
      .setDepth(DEPTH.flash);
    this.tweens.add({
      targets: overlay,
      alpha: 0,
      duration: 300,
      onComplete: () => overlay.destroy(),
    });
  }

  // ---------------------------------------------------------------- cleanup

  /** Release everything this scene attached. Safe to call more than once. */
  dispose(): void {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.tweens.killAll();
    this.input.removeAllListeners();
    this.input.keyboard?.removeAllListeners();
    this.walls = [];
    this.bunting = [];
    this.bookViews = [];
    this.aiViews = [];
    this.bgStrip = [];
    this.obstacleLabel = null;
    this.bookLabel = null;
    this.aiLabel = null;
    this.aiToast = null;
  }
}

/** Pick the obstacle art that best fits a wall's collision box. */
function pickObstacle(width: number, top: number): AssetKey {
  const ratio = top / Math.max(0.01, width);
  if (ratio > 1.25) return 'obstacle_phone';
  if (width / Math.max(0.01, top) > 1.5) {
    return top <= 0.95 ? 'obstacle_pillow' : 'obstacle_tv';
  }
  return 'obstacle_controller';
}
