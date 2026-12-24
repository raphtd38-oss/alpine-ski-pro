import * as pc from "playcanvas";
import { CRUMB, DUST, SnowCloud } from "../game/snow-cloud";
import type { Quality } from "../game/types";
import { rng } from "./geometry";
import { SHADED } from "./ski-tracks";

/* Draws the snow in the air (docs/NEIGE_PROJETEE.md): one translucent mesh of
 * small pictures that face the camera, in the light and the shadows of the scene. */

/** Flakes at the most. */
export const CROWD: Record<Quality, number> = { low: 300, medium: 800, high: 1600, ultra: 2600 };
/** How much of the snow behind it a flake hides at its best, by kind. */
export const OPACITY = [.95, .9, .2];
/** Distance (m) to the camera at which a flake is gone, and from which it shows whole. */
const NEAR = [[.3, 1.2], [.5, 2.2], [1.2, 5]] as const;
/** Time (s) the shutter is open, and the longest trace it leaves (m). */
const SHUTTER = 1 / 320, TRACE = .12;
/** Colour of the snow in the air (linear), on the side of the sun and away from it. */
const LIT = [.97, .98, 1], SHADE = [.40, .50, .68];
/** Pictures: four of each row, one row per kind and one more of dust. */
export const TILES = 4, TILE = 128;
const VERTEX = 12;
/** Part of the sun that the snow in the air stops: its crystals send most of the
 * light that they meet on its way, only a little aside. */
const STOPPED = .55;

/** Opacity of the pictures: crumbs, grains, and two rows of dust. */
let pictures: Uint8Array<ArrayBuffer> | undefined;
export function paintSnow() {
  const side = TILES * TILE, out = new Uint8Array(side * side), r = rng(20261224), lattice = Float32Array.from({ length: 4096 }, r);
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), n = (p: number, q: number) => lattice[(p * 73 + q * 179 + 8192) & 4095];
    return (n(i, j) * (1 - a) + n(i + 1, j) * a) * (1 - b) + (n(i, j + 1) * (1 - a) + n(i + 1, j + 1) * a) * b;
  };
  const cloud = (x: number, y: number) => .5 * noise(x * 3, y * 3) + .27 * noise(x * 7, y * 7) + .15 * noise(x * 15, y * 15) + .08 * noise(x * 31, y * 31);
  const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let tile = 0; tile < TILES * TILES; tile++) {
    const row = Math.floor(tile / TILES), left = (tile % TILES) * TILE, top = row * TILE, own = tile * 11.7, a = new Float32Array(TILE * TILE);
    if (row !== CRUMB) for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const px = (x + .5) / TILE * 2 - 1, py = (y + .5) / TILE * 2 - 1, d = Math.hypot(px, py), c = cloud(px + own, py - own), veil = smooth(1.02, .3, d + (c - .5) * .8);
      a[y * TILE + x] = veil * smooth(.18, .72, veil * .55 + c * .5) * (row === 1 ? .5 : 1);
    }
    // Crumbs: irregular lumps, large ones and the small ones around them.
    const lumps = row === CRUMB ? 5 + Math.floor(r() * 4) : row === 1 ? 520 : 0;
    for (let n = 0; n < lumps; n++) {
      const main = row === CRUMB && n === 0, spread = Math.sqrt(-2 * Math.log(1 - .97 * r())) * (row === CRUMB ? .34 : .40), turn = r() * 2 * Math.PI, size = main ? .42 + .12 * r() : row === CRUMB ? .06 + .12 * r() ** 2 : .008 + .05 * r() ** 4;
      const cx = main ? 0 : Math.cos(turn) * spread, cy = main ? 0 : Math.sin(turn) * spread, reach = Math.ceil((size * 1.5 + .02) * TILE / 2), own2 = r() * 90, whole = row === CRUMB ? 1 : .5 + .5 * r();
      const mx = (cx + 1) / 2 * TILE, my = (cy + 1) / 2 * TILE;
      for (let y = Math.max(0, Math.floor(my - reach)); y <= Math.min(TILE - 1, my + reach); y++) for (let x = Math.max(0, Math.floor(mx - reach)); x <= Math.min(TILE - 1, mx + reach); x++) {
        const dx = (x + .5 - mx) / TILE * 2, dy = (y + .5 - my) / TILE * 2, way = Math.atan2(dy, dx), edge = size * (.72 + .55 * noise(own2 + 2 * Math.cos(way), own2 + 2 * Math.sin(way))), v = whole * smooth(edge + .012, edge - .012 - .2 * size, Math.hypot(dx, dy));
        if (v > a[y * TILE + x]) a[y * TILE + x] = v;
      }
    }
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const rim = Math.min(x, y, TILE - 1 - x, TILE - 1 - y);
      out[(top + y) * side + left + x] = Math.round(255 * Math.min(1, a[y * TILE + x]) * Math.min(1, rim / 5));
    }
  }
  return out;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** What a flake shows of itself at a share `t` of its life. */
export const seen = (kind: number, t: number, age: number) => kind === CRUMB ? clamp01((1 - t) * 6)
  : kind === DUST ? clamp01(age / .1) * (1 - t) ** 1.6 : clamp01(age / .02 + .3) * (1 - t * t);

export class SnowSpray {
  readonly entity = new pc.Entity("Snow in the air");
  readonly cloud: SnowCloud;
  private readonly material = new pc.StandardMaterial();
  private readonly atlas: pc.Texture;
  private readonly mesh: pc.Mesh;
  /** What casts its shadow: the crumbs and the grains alone. */
  private readonly shade = new pc.StandardMaterial();
  private readonly caster: pc.MeshInstance;
  private readonly vertices: pc.VertexBuffer;
  private readonly data: Float32Array;
  /** Share of the sun that the mountains leave where the racer is. */
  light = 1;
  private eye?: pc.Vec3;
  /** Speed of the camera at the last drawing: a pause holds the picture. */
  private pan: readonly [number, number, number] = [0, 0, 0];
  /** Seconds of flight since the last drawing. */
  private flown = 0;

  constructor(private readonly app: pc.AppBase, parent: pc.Entity, private readonly camera: pc.Entity, private readonly sun: pc.Vec3,
    /** Part of the light that comes straight from the sun: little under a covered sky. */
    private readonly direct: number, quality: Quality, random: () => number) {
    const device = app.graphicsDevice, limit = CROWD[quality], side = TILES * TILE;
    this.cloud = new SnowCloud(limit, random);
    this.atlas = new pc.Texture(device, { name: "Pictures of snow in the air", width: side, height: side, format: pc.PIXELFORMAT_R8, mipmaps: true, levels: [pictures ??= paintSnow()],
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
    for (const m of [this.material, this.shade]) {
      m.name = "Snow in the air"; m.diffuse.set(1, 1, 1); m.diffuseVertexColor = true; m.specular.set(0, 0, 0); m.gloss = 0;
      m.opacityMap = this.atlas; m.opacityMapChannel = "r"; m.opacityVertexColor = true; m.opacityVertexColorChannel = "a"; m.alphaTest = .004;
      m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE; m.opacityShadowDither = pc.DITHER_BAYER8;
    }
    this.shade.opacity = STOPPED; this.material.update(); this.shade.update();

    const part = (semantic: string, components: number) => ({ semantic, components, type: pc.TYPE_FLOAT32 });
    const format = new pc.VertexFormat(device, [part(pc.SEMANTIC_POSITION, 3), part(pc.SEMANTIC_NORMAL, 3), part(pc.SEMANTIC_TEXCOORD0, 2), part(pc.SEMANTIC_COLOR, 4)]);
    this.vertices = new pc.VertexBuffer(device, format, limit * 4, { usage: pc.BUFFER_DYNAMIC });
    this.data = new Float32Array(this.vertices.lock() as ArrayBuffer);
    // The snow scatters the sun whichever side it is seen from: its pictures
    // are lit as if they faced it, a little upwards for the light of the sky.
    const up = new pc.Vec3(sun.x, sun.y + .5, sun.z).normalize();
    for (let v = 0; v < limit * 4; v++) this.data.set([up.x, up.y, up.z], v * VERTEX + 3);
    const order = new Uint16Array(limit * 6);
    for (let i = 0; i < limit; i++) order.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6);
    const indices = new pc.IndexBuffer(device, pc.INDEXFORMAT_UINT16, order.length, pc.BUFFER_STATIC, order.buffer), mesh = () => {
      const m = new pc.Mesh(device); m.vertexBuffer = this.vertices; m.indexBuffer = [indices]; m.aabb = new pc.BoundingBox();
      m.primitive = [{ type: pc.PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: 0, indexed: true }]; return m;
    };
    this.mesh = mesh();
    this.entity.addComponent("render", { meshInstances: [new pc.MeshInstance(this.mesh, this.material)], castShadows: false });
    this.caster = new pc.MeshInstance(mesh(), this.shade, this.entity); this.caster.castShadows = true;
    if (quality !== "low") app.scene.layers.getLayerById(pc.LAYERID_WORLD)!.addShadowCasters([this.caster]);
    this.entity.enabled = false;
    parent.addChild(this.entity);
    app.on("prerender", this.draw, this);
  }
  step(dt: number) { this.cloud.step(dt); this.flown += dt; }
  reset() { this.cloud.clear(); this.eye = undefined; this.pan = [0, 0, 0]; }

  /** Places the pictures for the camera of this image. */
  private draw() {
    const { cloud, data, camera } = this, count = cloud.count, eye = camera.getPosition(), flown = this.flown;
    this.entity.enabled = count > 0; this.flown = 0;
    // Speed of the camera: what it follows leaves no trace on the picture.
    if (flown > 0) {
      const last = this.eye ?? eye;
      this.pan = last.distance(eye) > 80 * flown ? [0, 0, 0] : [(eye.x - last.x) / flown, (eye.y - last.y) / flown, (eye.z - last.z) / flown];
      this.eye = eye.clone();
    }
    this.caster.visible = false;
    if (!count) return;
    const { x: rx, y: ry, z: rz } = camera.right, { x: ux, y: uy, z: uz } = camera.up, { x: fx, y: fy, z: fz } = camera.forward, { at, speed, plane, seed, kind: kinds, age, life } = cloud, sun = this.sun, [cx, cy, cz] = this.pan;
    const sunX = sun.x * rx + sun.y * ry + sun.z * rz, sunY = sun.x * ux + sun.y * uy + sun.z * uz, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    const dimmed = SHADED.map(v => v + (1 - v) * this.light), bright = LIT.map((v, k) => v * dimmed[k]), dark = SHADE.map((v, k) => (v + (.8 * LIT[k] - v) * (1 - this.direct)) * dimmed[k]);
    let o = 0, solid = 0;
    // The dust last: it casts no shadow.
    for (let n = 0; n < 2 * count; n++) {
      const i = n % count; if ((kinds[i] === DUST) !== n >= count) continue;
      if (n < count) solid++;
      const a = i * 3, x = at[a], y = at[a + 1], z = at[a + 2], kind = kinds[i], own = seed[i], r = cloud.radius(i), gx = plane[a + 1], gz = plane[a + 2], [gone, whole] = NEAR[kind];
      const far = (x - eye.x) * fx + (y - eye.y) * fy + (z - eye.z) * fz, alpha = OPACITY[kind] * seen(kind, age[i] / life[i], age[i]) * clamp01((far - gone) / (whole - gone)) * (.7 + .3 * own);
      let ax: number, ay: number, bx: number, by: number;
      if (kind === DUST) { const turn = own * 40 + (own - .5) * age[i]; ax = Math.cos(turn) * r; ay = Math.sin(turn) * r; bx = -ay; by = ax; }
      else {
        // Drawn out along the way it goes while the shutter is open.
        const vx = speed[a] - cx, vy = speed[a + 1] - cy, vz = speed[a + 2] - cz, p = vx * rx + vy * ry + vz * rz, q = vx * ux + vy * uy + vz * uz, pace = Math.hypot(p, q) + 1e-6, long = r + .5 * Math.min(TRACE, pace * SHUTTER);
        ax = p / pace * long; ay = q / pace * long; bx = -q / pace * r; by = p / pace * r;
        if (own > .5) { bx = -bx; by = -by; }
      }
      const above = y - plane[a] - gx * x - gz * z, perX = ry - gx * rx - gz * rz, perY = uy - gx * ux - gz * uz, soft = 1 / (.7 * r), dim = .35 / r;
      const tile = Math.floor(own * 997) % TILES, row = kind === DUST ? 2 + (Math.floor(own * 499) & 1) : kind, u0 = tile / TILES, v0 = row / TILES;
      for (let c = 0; c < 4; c++) {
        const s = c === 0 || c === 3 ? -1 : 1, t = c < 2 ? -1 : 1, px = ax * s + bx * t, py = ay * s + by * t, light = clamp01(.62 + dim * (px * sunX + py * sunY));
        const X = x + rx * px + ux * py, Y = y + ry * px + uy * py, Z = z + rz * px + uz * py;
        data[o] = X; data[o + 1] = Y; data[o + 2] = Z;
        data[o + 6] = u0 + (s + 1) / 2 / TILES; data[o + 7] = v0 + (t + 1) / 2 / TILES;
        for (let k = 0; k < 3; k++) data[o + 8 + k] = dark[k] + (bright[k] - dark[k]) * light;
        // No hard line where a picture goes into the snow.
        data[o + 11] = alpha * Math.max(-1, Math.min(1, (above + perX * px + perY * py) * soft));
        if (X < low[0]) low[0] = X; if (Y < low[1]) low[1] = Y; if (Z < low[2]) low[2] = Z; if (X > high[0]) high[0] = X; if (Y > high[1]) high[1] = Y; if (Z > high[2]) high[2] = Z;
        o += VERTEX;
      }
    }
    this.vertices.unlock();
    const box = new pc.BoundingBox(), shadow = this.caster.mesh!; box.setMinMax(new pc.Vec3(low), new pc.Vec3(high));
    this.mesh.primitive[0].count = count * 6; this.mesh.aabb = box; shadow.primitive[0].count = solid * 6; shadow.aabb = box; this.caster.visible = solid > 0;
  }
  destroy() {
    this.app.off("prerender", this.draw, this);
    this.app.scene.layers.getLayerById(pc.LAYERID_WORLD)?.removeShadowCasters([this.caster]);
    this.caster.destroy(); this.entity.destroy(); this.material.destroy(); this.shade.destroy(); this.atlas.destroy();
  }
}
