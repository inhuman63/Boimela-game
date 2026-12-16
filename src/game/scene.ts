/**
 * The endless runner scene.
 *
 * Why it plays the same on a cheap phone and a laptop:
 * - The world is simulated in metres on a fixed 120 Hz step (an accumulator
 *   driven by the frame delta), so the jump, the speed ramp and collisions
 *   never depend on the frame rate. A stalled frame is capped so the runner
 *   can never be teleported through an obstacle.
 * - The camera zooms to fit the 9 x 16 m world into the container, so every
 *   screen shows the same amount of world. Wider screens (a tablet) show more
 *   room ahead, never less.
 * - The camera looks ahead by `SPAWN.cameraLead` seconds, so the reaction
 *   window grows with the speed instead of shrinking.
 * - Entities are drawn once into Graphics objects; scrolling layers redraw
 *   only when a new tile enters the view. No textures, no assets.
 */

import Phaser from 'phaser';
import {
  BOOK,
  COLORS,
  CAM,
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
import {
  drawBackdrop,
  drawBook,
  drawBunting,
  drawDetailTile,
  drawFarTile,
  drawNearTile,
  drawRunner,
  drawWall,
} from './art';

const GROUND_Y = 0;
/** Simulation step, seconds. */
const STEP = 1 / 120;
/** Never simulate more than this much time in one frame (a stalled tab). */
const MAX_FRAME_DT = 160 / 1000;
/** The sprite's feet sit a hair above the collider so it reads as standing. */
const FOOT_OFFSET = -0.06;
/** Horizontal collider half width, shared by the game and the solver. */
const HW = PLAYER.w / 2;
/**
 * Minimum visible width in metres. A phone (9:16) sees the whole 9 x 16 design
 * (minus a hair of side crop); a tablet in portrait sees further ahead.
 */
const MIN_VIEW_W = 12.5;
/** Metres per village tile (about one screen wide). */
const VILLAGE_PERIOD = 11;
/** World metres between quantisation blocks (see drawEntities). */
const BLOCK = 64;

interface WallView {
  x: number;
  width: number;
  top: number;
  g: Phaser.GameObjects.Graphics;
  /** World block the graphic is currently drawn for. */
  block: number;
}

interface BuntingView {
  x: number;
  width: number;
  bottom: number;
  spans: number;
  g: Phaser.GameObjects.Graphics;
  block: number;
}

interface BookView {
  x: number;
  y: number;
  g: Phaser.GameObjects.Graphics;
  taken: boolean;
  block: number;
}

interface Layer {
  g: Phaser.GameObjects.Graphics;
  /** World x of the tile currently drawn into this graphics, if any. */
  key: number | undefined;
}

/** Most scenery tiles shown at once (a phone shows ~2, a tablet ~3). */
const LAYER_POOL = 8;

/** Draw the scenery tiles, far to near, at the tile origin ox. */
const SCENERY: ReadonlyArray<(g: Phaser.GameObjects.Graphics, ox: number, gy: number) => void> = [
  drawFarTile,
  drawNearTile,
  drawDetailTile,
];

export interface RunnerSceneHooks {
  /** Called exactly once per run, with whole metres and whole books. */
  onGameOver: (distance: number, books: number) => void;
  /** Size of the host element in CSS pixels (where Scale.FIT renders). */
  parentSize: { width: number; height: number };
}

export class RunnerScene extends Phaser.Scene {
  private readonly hooks: RunnerSceneHooks;
  private readonly parentSize: { width: number; height: number };

  /** World x of the runner's centre, metres. */
  private worldX = 0;
  /** Seconds of simulated running time (drives the speed). */
  private runTime = 0;
  private books = 0;
  private over = false;
  private paused = false;

  private vertical: VerticalState = createVertical();
  private accumulator = 0;
  private lastLandAt = -10;

  private spawner = createSpawner(1);
  private planCursor = 0;
  private lastBookX = Number.NEGATIVE_INFINITY;

  private walls: WallView[] = [];
  private bunting: BuntingView[] = [];
  private bookViews: BookView[] = [];
  private layers: Layer[] = [];
  /** Scenery tiles currently drawn, keyed by the world x of their tile. */
  private pools = new Map<number, Layer>();
  /** Metres per village tile (and the scenery loop below). */
  private layerPeriod = VILLAGE_PERIOD;

  private runner!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private hudText!: Phaser.GameObjects.Text;
  private pauseOverlay!: Phaser.GameObjects.Container;

  /** Visible world width in metres (>= MIN_VIEW_W). */
  private viewW = VIEW_W;
  /** World x of the left edge of the visible world. */
  private viewLeft = 0;
  /** Screen pixels per metre. */
  private zoom = 1;
  /** Screen y of the ground surface (the bottom of the canvas). */
  private stageY = 0;
  /** Everything in the world lives here; its transform is the camera. */
  private worldRoot!: Phaser.GameObjects.Container;
  private backdrop!: Phaser.GameObjects.Graphics;
  private backdropKey = '';

  private readonly onResize = () => this.layout();
  private readonly onVisibility = () => {
    if (document.hidden) this.setPaused(true);
  };

  constructor(hooks: RunnerSceneHooks) {
    super('runner');
    this.hooks = hooks;
    this.parentSize = hooks.parentSize;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.sky);
    this.walls = [];
    this.bunting = [];
    this.bookViews = [];
    this.over = false;
    this.paused = false;
    this.accumulator = 0;
    this.viewLeft = 0;
    this.worldX = 0;
    this.runTime = 0;
    this.books = 0;
    this.lastBookX = Number.NEGATIVE_INFINITY;
    this.vertical = createVertical();
    this.spawner = createSpawner((Date.now() & 0x7fffffff) | 1);
    // A little after the first moment of life: the player gets to see the
    // village before the first wall scrolls in.
    this.planCursor = spawnDelay(this.spawner.rng) * START_SPEED;

    // One container carries the whole world; its transform is the camera.
    this.worldRoot = this.add.container(0, 0).setDepth(0);

    this.backdrop = this.add.graphics();
    this.backdropKey = '';
    this.worldRoot.add(this.backdrop);

    // Scenery: a pool of graphics; each holds one village tile, drawn once
    // and then moved as the world scrolls.
    this.layerPeriod = VILLAGE_PERIOD;
    this.layers = [];
    this.pools = new Map();
    for (let i = 0; i < LAYER_POOL; i++) {
      const g = this.add.graphics();
      this.worldRoot.add(g);
      this.layers.push({ g, key: undefined });
    }

    this.runner = this.add.graphics();
    this.worldRoot.add(this.runner);

    // Screen-space UI (not in the world container).
    this.hud = this.add.graphics().setDepth(50);
    this.hudText = this.add
      .text(0, 0, '', {
        fontFamily: '"Noto Sans Bengali", "Hind Siliguri", system-ui, sans-serif',
        fontSize: '17px',
        color: '#FFF4DE',
        fontStyle: 'bold',
      })
      .setDepth(51);
    this.pauseOverlay = this.buildPauseOverlay();

    this.bindInput();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.dispose, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.dispose, this);

    this.layout();
    // Plan the first wave right away and draw the opening screen.
    this.maybePlan();
    this.updateLayers();
    this.drawEntities();
    this.drawRunnerSprite();
  }

  // ---------------------------------------------------------------- layout

  private speed(): number {
    return Math.min(MAX_SPEED, START_SPEED + SPEED_RAMP * this.runTime);
  }

  /** Zoom to fit the whole 9 x 16 world, then use spare width to see further. */
  private layout(): void {
    const w = Math.max(1, this.scale.width);
    const h = Math.max(1, this.scale.height);
    // The world/ground sits at the bottom of the stage, in screen pixels.
    // All art is drawn with y "up" from the ground (metres), so the world is
    // mirrored; x stays screen-ish because in a scaled container the scale
    // applies to the pixels but not to where a graphic is placed.
    const band = CAM.groundAboveBottom + CAM.skyHeight;
    this.zoom = Math.min(h / band, w / MIN_VIEW_W);
    this.viewW = Math.max(MIN_VIEW_W, w / this.zoom);
    // Screen y of the ground surface.
    this.stageY = h - CAM.groundAboveBottom * this.zoom;
    this.worldRoot.setScale(this.zoom, -this.zoom);

    this.updateCamera();
    this.drawHud();
    this.pauseOverlay.setPosition(this.screenWidth() / 2, this.screenHeight() / 2);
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
    this.worldRoot.setX(-this.viewLeft * this.zoom);
    this.worldRoot.setY(this.stageY);
  }

  /** Pick a free layer and (re)draw it so its village hugs the ground. */
  private showTile(layer: Layer, base: number): void {
    layer.g.clear();
    for (const draw of SCENERY) draw(layer.g, 0, GROUND_Y);
    layer.key = base;
    this.pools.set(base, layer);
    layer.g.setX(base - this.worldX);
    layer.g.setVisible(true);
  }

  private updateLayers(): void {
    const left = this.cameraLeft();
    const right = left + this.viewW;
    // The horizon and hills only depend on where the screen is: redraw the
    // backdrop (a handful of rects and ellipses) when it has moved.
    const backdropKey = `${Math.floor(left * 2) / 2}:${Math.round(this.viewW * 2)}`;
    if (this.backdropKey !== backdropKey) {
      this.backdropKey = backdropKey;
      drawBackdrop(this.backdrop, GROUND_Y, left, this.viewW);
    }
    // Scenery is drawn once per tile and then *moved*, not redrawn: in a
    // scaled container the scale applies to the geometry but not to where a
    // child is placed, so tiles are positioned with plain screen-space x.
    for (const layer of this.layers) {
      if (layer.key === undefined) continue;
      layer.g.setX(layer.key - this.worldX);
    }
    const first = Math.floor(left / this.layerPeriod) - 1;
    const last = Math.floor(right / this.layerPeriod) + 1;
    for (let i = first; i <= last; i++) {
      const base = i * this.layerPeriod;
      if (this.pools.has(base)) continue;
      const recycled = freeLayer(this.layers);
      if (!recycled) return;
      if (recycled.key !== undefined) this.pools.delete(recycled.key);
      this.showTile(recycled, base);
    }
    for (const layer of this.layers) {
      if (layer.key === undefined) {
        layer.g.setVisible(false);
        continue;
      }
      const inView = layer.key > left - this.layerPeriod && layer.key < right + this.layerPeriod;
      if (!inView) {
        layer.g.setVisible(false);
        this.pools.delete(layer.key);
        layer.key = undefined;
      }
    }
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
      const wave = planWave(this.spawner, startAhead, SPAWN.room * speed, speed);
      if (!wave) {
        // Nothing provably fair fitted: leave a gap and try again further on.
        this.planCursor += 2.5;
        continue;
      }
      this.instantiate(wave);
      this.planCursor = this.worldX + wave.extent + waveGap(this.spawner.rng, this.spawner.waves) * speed;
    }
  }

  /** A graphics of its own for one world entity (positioned by the caller). */
  private newItem(depth: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics().setDepth(depth);
    this.worldRoot.add(g);
    return g;
  }

  private instantiate(wave: Wave): void {
    for (const w of wave.walls) {
      this.walls.push({ x: this.worldX + w.x, width: w.width, top: w.top, g: this.newItem(2), block: -1 });
    }
    for (const b of wave.bunting) {
      this.bunting.push({
        x: this.worldX + b.x,
        width: b.width,
        bottom: b.bottom,
        spans: b.spans,
        g: this.newItem(3),
        block: -1,
      });
    }
    for (const b of wave.books) {
      const x = this.worldX + b.x;
      // The contract: books at least 2 s apart, measured at top speed so the
      // spacing only ever grows for a real player (who is slower than that).
      if ((x - this.lastBookX) / MAX_SPEED < BOOK.minGap + BOOK.gapBuffer) continue;
      this.lastBookX = x;
      this.bookViews.push({ x, y: b.y, g: this.newItem(4), taken: false, block: -1 });
    }
  }

  // ------------------------------------------------------------- collision

  private collide(): void {
    const feet = this.vertical.y - PLAYER.h;
    for (const w of this.walls) {
      const overlap = Math.abs(w.x + w.width / 2 - this.worldX) < w.width / 2 + HW;
      // The feet must be above the wall top (a hair of forgiveness).
      if (overlap && feet < w.top - 0.05) {
        this.gameOver();
        return;
      }
    }
    for (const b of this.bunting) {
      const overlap = this.worldX + HW > b.x && this.worldX - HW < b.x + b.width;
      // The head must stay below the bunting's underside.
      if (overlap && this.vertical.y > b.bottom - FOOT_OFFSET) {
        this.gameOver();
        return;
      }
    }
    for (const book of this.bookViews) {
      if (book.taken) continue;
      const half = (BOOK.size * BOOK.hitFrac) / 2;
      const dy = this.vertical.y - PLAYER.h;
      const overlapX = Math.abs(book.x - this.worldX) < half + HW;
      const overlapY = dy < book.y + half * 2 && this.vertical.y > book.y;
      if (overlapX && overlapY) {
        book.taken = true;
        this.books += 1;
        book.g.clear();
        this.pop(book.x, book.y + BOOK.size / 2);
      }
    }
  }

  private pop(x: number, y: number): void {
    // Drawn at the origin and positioned, for the same reason as the entities.
    const ring = this.newItem(5);
    ring.lineStyle(0.06, COLORS.red, 1);
    ring.strokeCircle(0, 0, 0.26);
    ring.fillStyle(COLORS.cream, 0.85);
    ring.fillCircle(0, 0, 0.17);
    ring.setPosition(x - this.worldX, y);
    this.tweens.add({
      targets: ring,
      alpha: 0,
      scale: 2.4,
      duration: 240,
      onComplete: () => ring.destroy(),
    });
  }

  // ------------------------------------------------------------------ loop

  update(_time: number, delta: number): void {
    // Follow the runner before anything is drawn (the camera matrix is read
    // during the render pass, after this update).
    this.updateCamera();
    if (this.over) {
      this.drawRunnerSprite();
      return;
    }
    if (this.paused) {
      this.accumulator = 0;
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
    this.updateLayers();
    this.drawEntities();
    this.drawRunnerSprite();
    this.drawHud();
  }

  /** Where the runner is on screen, in canvas pixels (for tests). */
  position(): { x: number; y: number; over: boolean } {
    return {
      x: (this.worldX - this.cameraLeft()) * this.zoom,
      y: this.stageY - (this.vertical.y - PLAYER.h + FOOT_OFFSET) * this.zoom,
      over: this.over,
    };
  }

  private fixedStep(dt: number): void {
    this.runTime += dt;
    const speed = this.speed();
    // The runner advances by the distance travelled in the air of this step
    // plus the unused share of the step it spent on the ground after
    // touching down. Charging exactly that share makes the jump distance
    // independent of the frame rate (stepVertical carries the remainder).
    stepVertical(this.vertical, dt, speed);
    const v = this.vertical;
    this.worldX += speed * (v.phase === 'ground' ? v.carry : dt);


    this.maybePlan();
    this.collide();
    this.despawn();
  }

  /** Forget entities that have scrolled off the left of the screen. */
  private despawn(): void {
    const cutoff = this.cameraLeft() - 6;
    if (this.walls.length > 48 && this.walls[0].x < cutoff) {
      this.walls = this.walls.filter((w) => {
        if (w.x >= cutoff) return true;
        w.g.destroy();
        return false;
      });
    }
    if (this.bunting.length > 48 && this.bunting[0].x < cutoff) {
      this.bunting = this.bunting.filter((b) => {
        if (b.x >= cutoff) return true;
        b.g.destroy();
        return false;
      });
    }
    if (this.bookViews.length > 48 && this.bookViews[0].x < cutoff) {
      this.bookViews = this.bookViews.filter((b) => {
        if (b.x >= cutoff) return true;
        b.g.destroy();
        return false;
      });
    }
  }

  // ------------------------------------------------------------------ art

  private drawEntities(): void {
    // Full-resolution geometry is expensive in a scaled container on a phone,
    // so each entity is drawn once into a small graphic and then simply
    // moved: it is redrawn only when it crosses into a new "block" of world
    // space (blocks are BLOCK metres apart and fade 0.5 m before an edge is
    // reached, so no redraw or step is ever visible). Relative positions
    // inside an entity are unaffected by that quantisation.
    const left = this.cameraLeft();
    const right = left + this.viewW;
    const block = Math.floor(this.worldX / BLOCK);
    // Drawn block B is all that is needed; until the runner is within 0.5 m of
    // its edge, move the graphic so it sits exactly on the entity.
    const drift = this.worldX - block * BLOCK;
    const useBlock = drift > BLOCK - 0.5 ? block + 1 : block;
    const shift = (block - useBlock) * BLOCK;

    for (const w of this.walls) {
      const visible = w.x > left - w.width - 1 && w.x < right;
      w.g.setVisible(visible);
      if (!visible) continue;
      if (w.block !== useBlock) {
        drawWall(w.g, 0, w.width, w.top);
        w.block = useBlock;
      }
      w.g.setX(w.x - this.worldX + shift);
    }
    for (const b of this.bunting) {
      const visible = b.x > left - b.width - 1 && b.x < right;
      b.g.setVisible(visible);
      if (!visible) continue;
      if (b.block !== useBlock) {
        drawBunting(b.g, 0, b.width, b.bottom, b.spans);
        b.block = useBlock;
      }
      b.g.setX(b.x - this.worldX + shift);
    }
    for (const book of this.bookViews) {
      const visible = !book.taken && book.x > left - 1 && book.x < right;
      book.g.setVisible(visible);
      if (!visible) continue;
      if (book.block !== useBlock) {
        drawBook(book.g, 0, book.y, BOOK.size);
        book.block = useBlock;
      }
      book.g.setX(book.x - this.worldX + shift);
    }
  }

  private drawRunnerSprite(): void {
    // The graphic is positioned and the sprite drawn around the origin; the
    // buffer is cleared here (the art draws in whatever order it likes).
    this.runner.clear();
    this.runner.setX(this.worldX);
    drawRunner(this.runner, {
      x: 0,
      feet: Math.max(-0.32, this.vertical.y - PLAYER.h + FOOT_OFFSET),
      runPhase: this.worldX * 1.15,
      airborne: this.vertical.phase !== 'ground',
      falling: this.vertical.phase === 'fall',
      squash: squashOf(this.vertical),
      sinceLand: this.runTime - this.lastLandAt,
    });
  }

  // ------------------------------------------------------------------ HUD

  private drawHud(): void {
    // CSS pixels of the real screen: the bar spans the whole width.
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
    const font = '"Noto Sans Bengali", "Hind Siliguri", system-ui, sans-serif';
    const w = this.screenWidth();
    const h = this.screenHeight();
    const shade = this.add.rectangle(0, 0, w, h, 0x1b5e20, 0.62).setOrigin(0.5);
    const panel = this.add.rectangle(0, 0, 280, 168, 0xfff4de, 1).setStrokeStyle(3, 0xc62828);
    const title = this.add
      .text(0, -46, 'বিরতি', { fontFamily: font, fontSize: '26px', color: '#1B5E20', fontStyle: 'bold' })
      .setOrigin(0.5);
    const hint = this.add
      .text(0, -10, 'চালিয়ে যেতে স্ক্রিনে আলতো করুন', {
        fontFamily: font,
        fontSize: '15px',
        color: '#2B221B',
        align: 'center',
        wordWrap: { width: 250 },
      })
      .setOrigin(0.5);
    const resume = this.add.rectangle(0, 46, 190, 46, 0x2e7d32).setStrokeStyle(2, 0x1b5e20);
    const resumeText = this.add
      .text(0, 46, 'চালিয়ে যান ▶', { fontFamily: font, fontSize: '18px', color: '#FFF4DE', fontStyle: 'bold' })
      .setOrigin(0.5);
    resume.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      // The scene-level tap handler also resumes; make sure the overlay's
      // button does not *also* start a jump.
      this.setPaused(false);
    });
    return this.add
      .container(0, 0, [shade, panel, title, hint, resume, resumeText])
      .setDepth(60)
      .setVisible(false);
  }

  // ----------------------------------------------------------------- input

  private bindInput(): void {
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (this.over) return;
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
      keys.on('keydown-SPACE', () => this.jump());
      keys.on('keydown-UP', () => this.jump());
      keys.on('keydown-P', () => this.setPaused(!this.paused));
      keys.on('keydown-ESC', () => this.setPaused(!this.paused));
    }
  }

  private isPauseButton(p: Phaser.Input.Pointer): boolean {
    const w = this.screenWidth();
    const bw = Math.min(w - 24, 430);
    const right = w / 2 + bw / 2;
    // Generous target, plus the whole bar's right end.
    return p.x > right - 56 && p.x < w && p.y > 0 && p.y < 56;
  }

  /** The real screen size in CSS pixels (the canvas is scaled to fit). */
  private screenWidth(): number {
    // Phaser's own displayScale is computed before its canvas bounds are
    // refreshed (so it lags by one resize); read the canvas directly.
    const canvas = this.game.canvas;
    const css = canvas && canvas.getBoundingClientRect().width > 0 ? canvas.getBoundingClientRect().width : 0;
    return css > 0 ? css : Math.max(1, this.parentSize.width);
  }

  private screenHeight(): number {
    const canvas = this.game.canvas;
    const css = canvas && canvas.getBoundingClientRect().height > 0 ? canvas.getBoundingClientRect().height : 0;
    return css > 0 ? css : Math.max(1, this.parentSize.height);
  }

  private jump(): void {
    if (this.over || this.paused) return;
    // The first tap jumps; a tap in the air jumps again.
    tryJump(this.vertical);
  }

  // -------------------------------------------------------------------- end

  private gameOver(): void {
    if (this.over) return;
    this.over = true;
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
      .rectangle(this.screenWidth() / 2, this.screenHeight() / 2, this.screenWidth(), this.screenHeight(), COLORS.red, 0.32)
      .setDepth(55);
    this.tweens.add({ targets: overlay, alpha: 0, duration: 300, onComplete: () => overlay.destroy() });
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
    this.layers = [];
  }
}

/** Pick a pool layer that is free, or the one whose tile is furthest behind. */
function freeLayer(layers: Layer[]): Layer | undefined {
  let best: Layer | undefined;
  for (const layer of layers) {
    if (layer.key === undefined) return layer;
    if (!best || (best.key ?? 0) > layer.key) best = layer;
  }
  return best;
}

/**
 * Art-only squash factor for the runner: landing squashes it, jumping
 * stretches it. Purely cosmetic and frame-rate independent.
 */
function squashOf(s: VerticalState): number {
  if (s.phase === 'rise') return -0.6;
  if (s.phase === 'ground') return 0;
  return -0.2;
}
