import * as pc from "playcanvas";
import { CRUMB, DUST, SnowCloud } from "../game/snow-cloud";
import type { Quality } from "../game/types";
import { SHADED } from "./ski-tracks";
import { clamp01, CORNER, Pan, SHUTTER, SnowPictures, TILES } from "./snow-pictures";

/* Draws the snow in the air (docs/NEIGE_PROJETEE.md): one translucent mesh of
 * small pictures that face the camera, in the light and the shadows of the scene. */

/** Flakes at the most. */
export const CROWD: Record<Quality, number> = { low: 300, medium: 800, high: 1600, ultra: 2600 };
/** How much of the snow behind it a flake hides at its best, by kind. */
export const OPACITY = [.95, .9, .2];
/** Distance (m) to the camera at which a flake is gone, and from which it shows whole. */
const NEAR = [[.3, 1.2], [.5, 2.2], [1.2, 5]] as const;
/** Longest trace (m) that a flake leaves while the shutter is open. */
const TRACE = .12;
/** Colour of the snow in the air (linear), on the side of the sun and away from it. */
const LIT = [.97, .98, 1], SHADE = [.40, .50, .68];
/** Part of the sun that the snow in the air stops: its crystals send most of the
 * light that they meet on its way, only a little aside. */
const STOPPED = .55;

/** What a flake shows of itself at a share `t` of its life. */
export const seen = (kind: number, t: number, age: number) => kind === CRUMB ? clamp01((1 - t) * 6)
  : kind === DUST ? clamp01(age / .1) * (1 - t) ** 1.6 : clamp01(age / .02 + .3) * (1 - t * t);

export class SnowSpray {
  readonly entity = new pc.Entity("Snow in the air");
  readonly cloud: SnowCloud;
  private readonly pictures: SnowPictures;
  private readonly drawn: pc.MeshInstance;
  /** What casts its shadow: the crumbs and the grains alone. */
  private readonly shade: pc.StandardMaterial;
  private readonly caster: pc.MeshInstance;
  /** Share of the sun that the mountains leave where the racer is. */
  light = 1;
  private readonly pan = new Pan();
  /** Seconds of flight since the last drawing. */
  private flown = 0;

  constructor(private readonly app: pc.AppBase, parent: pc.Entity, private readonly camera: pc.Entity, private readonly sun: pc.Vec3,
    /** Part of the light that comes straight from the sun: little under a covered sky. */
    private readonly direct: number, quality: Quality, random: () => number) {
    this.cloud = new SnowCloud(CROWD[quality], random);
    // The snow scatters the sun whichever side it is seen from: its pictures
    // are lit as if they faced it, a little upwards for the light of the sky.
    this.pictures = new SnowPictures(app.graphicsDevice, "Snow in the air", CROWD[quality], new pc.Vec3(sun.x, sun.y + .5, sun.z).normalize());
    this.shade = this.pictures.look(); this.shade.opacity = STOPPED; this.shade.update();
    this.drawn = this.pictures.instance(this.pictures.material);
    this.entity.addComponent("render", { meshInstances: [this.drawn], castShadows: false });
    this.caster = this.pictures.instance(this.shade, this.entity); this.caster.castShadows = true;
    if (quality !== "low") app.scene.layers.getLayerById(pc.LAYERID_WORLD)!.addShadowCasters([this.caster]);
    this.entity.enabled = this.caster.visible = false;
    parent.addChild(this.entity);
    app.on("prerender", this.draw, this);
  }
  step(dt: number) { this.cloud.step(dt); this.flown += dt; }
  reset() { this.cloud.clear(); this.pan.reset(); }

  /** Places the pictures for the camera of this image. */
  private draw() {
    const { cloud, camera } = this, { data } = this.pictures, count = cloud.count, eye = camera.getPosition();
    // What the camera follows leaves no trace on the picture.
    this.pan.follow(eye, this.flown); this.flown = 0;
    this.entity.enabled = count > 0; this.caster.visible = false;
    if (!count) return;
    const { x: rx, y: ry, z: rz } = camera.right, { x: ux, y: uy, z: uz } = camera.up, { x: fx, y: fy, z: fz } = camera.forward, { at, speed, plane, seed, kind: kinds, age, life } = cloud, sun = this.sun, { x: cx, y: cy, z: cz } = this.pan.speed;
    const sunX = sun.x * rx + sun.y * ry + sun.z * rz, sunY = sun.x * ux + sun.y * uy + sun.z * uz;
    const dimmed = SHADED.map(v => v + (1 - v) * this.light), bright = LIT.map((v, k) => v * dimmed[k]), dark = SHADE.map((v, k) => (v + (.8 * LIT[k] - v) * (1 - this.direct)) * dimmed[k]);
    let o = 0, solid = 0;
    // The dust last: it casts no shadow.
    for (let n = 0; n < 2 * count; n++) {
      const i = n % count; if ((kinds[i] === DUST) !== n >= count) continue;
      if (n < count) solid++;
      const a = i * 3, x = at[a], y = at[a + 1], z = at[a + 2], kind = kinds[i], own = seed[i], r = cloud.radius(i), gx = plane[a + 1], gz = plane[a + 2], [gone, whole] = NEAR[kind];
      const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, far = dx * fx + dy * fy + dz * fz, alpha = OPACITY[kind] * seen(kind, age[i] / life[i], age[i]) * clamp01((far - gone) / (whole - gone)) * (.7 + .3 * own);
      let ax: number, ay: number, bx: number, by: number;
      if (kind === DUST) { const turn = own * 40 + (own - .5) * age[i]; ax = Math.cos(turn) * r; ay = Math.sin(turn) * r; bx = -ay; by = ax; }
      else {
        // Drawn out along the way it goes on the picture while the shutter is
        // open: what comes near also spreads from the middle.
        const vx = speed[a] - cx, vy = speed[a + 1] - cy, vz = speed[a + 2] - cz, near = (vx * fx + vy * fy + vz * fz) / Math.max(.3, far);
        const p = vx * rx + vy * ry + vz * rz - near * (dx * rx + dy * ry + dz * rz), q = vx * ux + vy * uy + vz * uz - near * (dx * ux + dy * uy + dz * uz), pace = Math.hypot(p, q) + 1e-6, long = r + .5 * Math.min(TRACE, pace * SHUTTER);
        ax = p / pace * long; ay = q / pace * long; bx = -q / pace * r; by = p / pace * r;
        if (own > .5) { bx = -bx; by = -by; }
      }
      const above = y - plane[a] - gx * x - gz * z, perX = ry - gx * rx - gz * rz, perY = uy - gx * ux - gz * uz, soft = 1 / (.7 * r), dim = .35 / r;
      const tile = Math.floor(own * 997) % TILES, row = kind === DUST ? 2 + (Math.floor(own * 499) & 1) : kind, u0 = tile / TILES, v0 = row / TILES;
      for (let c = 0; c < 4; c++) {
        const s = c === 0 || c === 3 ? -1 : 1, t = c < 2 ? -1 : 1, px = ax * s + bx * t, py = ay * s + by * t, light = clamp01(.62 + dim * (px * sunX + py * sunY));
        data[o] = x + rx * px + ux * py; data[o + 1] = y + ry * px + uy * py; data[o + 2] = z + rz * px + uz * py;
        data[o + 6] = u0 + (s + 1) / 2 / TILES; data[o + 7] = v0 + (t + 1) / 2 / TILES;
        for (let k = 0; k < 3; k++) data[o + 8 + k] = dark[k] + (bright[k] - dark[k]) * light;
        // No hard line where a picture goes into the snow.
        data[o + 11] = alpha * Math.max(-1, Math.min(1, (above + perX * px + perY * py) * soft));
        o += CORNER;
      }
    }
    this.pictures.send([[this.drawn, count], [this.caster, solid]]);
  }
  destroy() {
    this.app.off("prerender", this.draw, this);
    this.app.scene.layers.getLayerById(pc.LAYERID_WORLD)?.removeShadowCasters([this.caster]);
    this.caster.destroy(); this.entity.destroy(); this.shade.destroy(); this.pictures.destroy();
  }
}
