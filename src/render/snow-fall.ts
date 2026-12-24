import * as pc from "playcanvas";
import type { Quality } from "../game/types";
import { rng } from "./geometry";
import { clamp01, CORNER, Pan, SHUTTER, SnowPictures, TILES } from "./snow-pictures";

/* The snow that falls from the sky (docs/NEIGE_PROJETEE.md). A box of air goes
 * with the camera: a flake that leaves it on one side comes back on the other,
 * and everywhere else it stays where it is in the world while the camera moves. */

/** Flakes in the box, and the share of them that the camera sees at the most. */
export const FALLING: Record<Quality, number> = { low: 1500, medium: 3500, high: 6000, ultra: 9000 };
const SEEN = .4;
/** Size of the box (m), and how far ahead and above the camera its centre is. */
export const BOX = [12, 7, 12] as const;
const AHEAD = 4.5, ABOVE = 1.5;
/** Wind and fall (m/s), and the way (m) that a flake swings on both sides. Flakes
 * measured in the field fall at 1.1 to 1.4 m/s, in air that stirs at 0.2 m/s
 * (Li, Guala and Hong 2024, arXiv:2406.08737). */
const WIND = [.55, -.3], FALL = 1.2, SWING = .07;
/** Half the side of their pictures (m), about twice the radius of the flake on
 * it; the least that is drawn (pixels); the longest trace (m). */
const SMALL = .006, LARGE = .018, LEAST = 1.3, TRACE = .10;

/** What a roof near the camera keeps out of the snow: nothing where there is none. */
export type Roof = (eye: pc.Vec3) => ((x: number, y: number, z: number) => boolean) | undefined;

/** Ways of falling: each flake has one of them. */
const WAYS = 32;

/** The flakes of the box, wherever its centre is. */
export class Flurry {
  /** Four numbers of its own for each flake: its place in the box and its size. */
  readonly own: Float64Array;
  private time = 0;
  /** Swing (m), its speed and the speed of the fall (m/s) of each way of falling. */
  private readonly swing = new Float64Array(WAYS);
  private readonly sway = new Float64Array(WAYS);
  private readonly fall = Float64Array.from({ length: WAYS }, (_, k) => FALL * (.75 + .5 * k / WAYS));
  /** Place and speed (x, y, z) of the last flake that was asked for. */
  readonly now = new Float64Array(6);
  constructor(readonly count: number, seed = 20261225) { const r = rng(seed); this.own = Float64Array.from({ length: count * 4 }, r); this.step(0); }
  step(dt: number) {
    this.time += dt;
    for (let k = 0; k < WAYS; k++) { const pace = 2.2 + 2 * ((k * 7) % WAYS) / WAYS, turn = pace * this.time + 2.4 * k; this.swing[k] = SWING * Math.sin(turn); this.sway[k] = SWING * pace * Math.cos(turn); }
  }
  /** Places a flake in the box around a centre. */
  place(i: number, cx: number, cy: number, cz: number) {
    const { own, now, time } = this, o = i * 4, k = i % WAYS, fall = this.fall[k];
    const x = own[o] * BOX[0] + WIND[0] * time + this.swing[k] - cx, y = own[o + 1] * BOX[1] - fall * time - cy, z = own[o + 2] * BOX[2] + WIND[1] * time - cz;
    now[0] = cx + x - BOX[0] * Math.floor(x / BOX[0] + .5); now[1] = cy + y - BOX[1] * Math.floor(y / BOX[1] + .5); now[2] = cz + z - BOX[2] * Math.floor(z / BOX[2] + .5);
    now[3] = WIND[0] + this.sway[k]; now[4] = -fall; now[5] = WIND[1];
    return now;
  }
  /** Share of a flake that shows at a place from the centre: none at the walls
   * of the box, where it changes sides. */
  static shown(x: number, y: number, z: number) { return clamp01(6 * (1 - 2 * Math.max(Math.abs(x) / BOX[0], Math.abs(y) / BOX[1], Math.abs(z) / BOX[2]))); }
}

export class SnowFall {
  readonly entity = new pc.Entity("Falling snow");
  readonly flurry: Flurry;
  private readonly pictures: SnowPictures;
  private readonly drawn: pc.MeshInstance;
  private readonly most: number;
  private readonly pan = new Pan();
  private flown = 0;

  constructor(private readonly app: pc.AppBase, parent: pc.Entity, private readonly camera: pc.Entity, quality: Quality, private readonly roof?: Roof) {
    this.flurry = new Flurry(FALLING[quality]);
    this.most = Math.ceil(SEEN * FALLING[quality]);
    this.pictures = new SnowPictures(app.graphicsDevice, "Falling snow", this.most, pc.Vec3.UP);
    this.drawn = this.pictures.instance(this.pictures.material);
    this.entity.addComponent("render", { meshInstances: [this.drawn], castShadows: false });
    parent.addChild(this.entity);
    app.on("prerender", this.draw, this);
  }
  /** Flakes drawn in the last image. */
  get count() { return this.drawn.mesh!.primitive[0].count / 6; }
  step(dt: number) { this.flurry.step(dt); this.flown += dt; }
  reset() { this.pan.reset(); }

  private draw() {
    const { camera, flurry } = this, { data } = this.pictures, eye = camera.getPosition(), lens = camera.camera!, { x: rx, y: ry, z: rz } = camera.right, { x: ux, y: uy, z: uz } = camera.up, { x: fx, y: fy, z: fz } = camera.forward;
    this.pan.follow(eye, this.flown); this.flown = 0;
    const { x: cx, y: cy, z: cz } = this.pan.speed, level = Math.hypot(fx, fz) || 1, high = Math.tan(lens.fov * Math.PI / 360), wide = high * lens.aspectRatio, pixel = 2 * high / Math.max(1, this.app.graphicsDevice.height);
    const mx = eye.x + AHEAD * fx / level, my = eye.y + ABOVE, mz = eye.z + AHEAD * fz / level;
    const under = this.roof?.(eye); let o = 0, count = 0;
    for (let i = 0; i < flurry.count && count < this.most; i++) {
      const at = flurry.place(i, mx, my, mz), x = at[0], y = at[1], z = at[2], dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, far = dx * fx + dy * fy + dz * fz;
      if (far < .4) continue;
      const X = (dx * rx + dy * ry + dz * rz) / far, Y = (dx * ux + dy * uy + dz * uz) / far;
      if (Math.abs(X) > wide * 1.1 || Math.abs(Y) > high * 1.1 || under?.(x, y, z)) continue;
      const look = flurry.own[i * 4 + 3], r = SMALL + (LARGE - SMALL) * look * look, R = Math.max(r, LEAST * far * pixel);
      // Way on the picture while the shutter is open: what comes near also spreads.
      const vx = at[3] - cx, vy = at[4] - cy, vz = at[5] - cz, near = vx * fx + vy * fy + vz * fz, p = vx * rx + vy * ry + vz * rz - X * near, q = vx * ux + vy * uy + vz * uz - Y * near, pace = Math.hypot(p, q) + 1e-6, trace = .5 * Math.min(TRACE, pace * SHUTTER);
      // The same snow on a larger picture hides less of what is behind it.
      const alpha = .95 * Flurry.shown(x - mx, y - my, z - mz) * clamp01((far - .4) / .8) * (r / R) * Math.sqrt(R / (R + trace));
      if (alpha < .01) continue;
      const ax = p / pace * (R + trace), ay = q / pace * (R + trace), bx = -q / pace * R, by = p / pace * R, u0 = (i % TILES) / TILES;
      for (let c = 0; c < 4; c++) {
        const s = c === 0 || c === 3 ? -1 : 1, t = c < 2 ? -1 : 1, px = ax * s + bx * t, py = ay * s + by * t;
        data[o] = x + rx * px + ux * py; data[o + 1] = y + ry * px + uy * py; data[o + 2] = z + rz * px + uz * py;
        data[o + 6] = u0 + (s + 1) / 2 / TILES; data[o + 7] = (t + 1) / 2 / TILES;
        data[o + 8] = data[o + 9] = data[o + 10] = 1; data[o + 11] = alpha;
        o += CORNER;
      }
      count++;
    }
    this.pictures.send([[this.drawn, count]]);
  }
  destroy() { this.app.off("prerender", this.draw, this); this.entity.destroy(); this.pictures.destroy(); }
}
