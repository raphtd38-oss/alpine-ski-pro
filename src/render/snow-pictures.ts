import * as pc from "playcanvas";
import { CRUMB } from "../game/snow-cloud";
import { rng } from "./geometry";

/* Small translucent pictures of snow that its owners place in front of the
 * camera at every image: what the skis throw (snow-spray.ts) and what falls
 * from the sky (snow-fall.ts). One mesh and one drawing for all of them. */

/** Pictures: four of each row, one row per kind and one more of dust. */
export const TILES = 4, TILE = 128;
/** Opacity of the pictures: crumbs, grains, and two rows of dust. */
export function paintSnow() {
  const side = TILES * TILE, out = new Uint8Array(side * side), r = rng(20261224), lattice = Float32Array.from({ length: 4096 }, r);
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), n = (p: number, q: number) => lattice[(p * 73 + q * 179 + 8192) & 4095];
    return (n(i, j) * (1 - a) + n(i + 1, j) * a) * (1 - b) + (n(i, j + 1) * (1 - a) + n(i + 1, j + 1) * a) * b;
  };
  const cloud = (x: number, y: number) => .5 * noise(x * 3, y * 3) + .27 * noise(x * 7, y * 7) + .15 * noise(x * 15, y * 15) + .08 * noise(x * 31, y * 31);
  const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const spread = () => Math.sqrt(-2 * Math.log(1 - .97 * r())) * Math.cos(2 * Math.PI * r());
  for (let tile = 0; tile < TILES * TILES; tile++) {
    const row = Math.floor(tile / TILES), left = (tile % TILES) * TILE, top = row * TILE, own = tile * 11.7, a = new Float32Array(TILE * TILE);
    if (row > 1) for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const px = (x + .5) / TILE * 2 - 1, py = (y + .5) / TILE * 2 - 1, d = Math.hypot(px, py), c = cloud(px + own, py - own), veil = smooth(1.02, .3, d + (c - .5) * .8);
      a[y * TILE + x] = veil * smooth(.18, .72, veil * .55 + c * .5);
    }
    // Grains fly in wisps, with a mist of finer ones around them: a round cloud of them shows as a ball.
    const wisps = row === 1 ? [[0, 0, 0, .34, .34], ...Array.from({ length: 8 }, () => [.25 * spread(), .25 * spread(), 2 * Math.PI * r(), .10 + .20 * r(), .05 + .08 * r()])] : [], mist = new Float32Array(TILE * TILE);
    // Crumbs: irregular lumps, large ones and the small ones around them.
    const lumps = row === CRUMB ? 5 + Math.floor(r() * 4) : row === 1 ? 520 : 0;
    for (let n = 0; n < lumps; n++) {
      const main = row === CRUMB && n === 0, away = Math.sqrt(-2 * Math.log(1 - .97 * r())), turn = r() * 2 * Math.PI, size = main ? .42 + .12 * r() : row === CRUMB ? .06 + .12 * r() ** 2 : .008 + .05 * r() ** 4;
      let cx = main ? 0 : .34 * Math.cos(turn) * away, cy = main ? 0 : .34 * Math.sin(turn) * away;
      if (row === 1) {
        const [x, y, way, long, wide] = wisps[Math.floor(wisps.length * r() ** 1.3)], p = long * Math.cos(turn) * away, q = wide * Math.sin(turn) * away;
        cx = x + Math.cos(way) * p - Math.sin(way) * q; cy = y + Math.sin(way) * p + Math.cos(way) * q;
        for (let v = 0; v < TILE; v += 1) for (let u = 0; u < TILE; u += 1) mist[v * TILE + u] += .04 * Math.exp(-60 * (((u + .5) / TILE * 2 - 1 - cx) ** 2 + ((v + .5) / TILE * 2 - 1 - cy) ** 2));
      }
      const reach = Math.ceil((size * 1.5 + .02) * TILE / 2), own2 = r() * 90, whole = row === CRUMB ? 1 : .5 + .5 * r();
      const mx = (cx + 1) / 2 * TILE, my = (cy + 1) / 2 * TILE;
      for (let y = Math.max(0, Math.floor(my - reach)); y <= Math.min(TILE - 1, my + reach); y++) for (let x = Math.max(0, Math.floor(mx - reach)); x <= Math.min(TILE - 1, mx + reach); x++) {
        const dx = (x + .5 - mx) / TILE * 2, dy = (y + .5 - my) / TILE * 2, way = Math.atan2(dy, dx), edge = size * (.72 + .55 * noise(own2 + 2 * Math.cos(way), own2 + 2 * Math.sin(way))), v = whole * smooth(edge + .012, edge - .012 - .2 * size, Math.hypot(dx, dy));
        if (v > a[y * TILE + x]) a[y * TILE + x] = v;
      }
    }
    if (row === 1) for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const k = y * TILE + x, c = cloud(x / TILE * 2 + own, y / TILE * 2 - own);
      a[k] = Math.max(a[k], .62 * (1 - Math.exp(-mist[k])) * smooth(.2, .7, c));
    }
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const rim = Math.min(x, y, TILE - 1 - x, TILE - 1 - y);
      out[(top + y) * side + left + x] = Math.round(255 * Math.min(1, a[y * TILE + x]) * Math.min(1, rim / 5));
    }
  }
  return out;
}
let painted: Uint8Array<ArrayBuffer> | undefined;

/** Numbers of a corner: place, normal, place in the pictures, colour, opacity. */
export const CORNER = 12;
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class SnowPictures {
  /** Four corners for each picture, filled by the owner. */
  readonly data: Float32Array;
  readonly material: pc.StandardMaterial;
  private readonly atlas: pc.Texture;
  private readonly vertices: pc.VertexBuffer;
  private readonly indices: pc.IndexBuffer;

  /** At the most `limit` pictures, lit as if they faced `towards`. */
  constructor(private readonly device: pc.GraphicsDevice, private readonly name: string, limit: number, towards: pc.Vec3) {
    const side = TILES * TILE, part = (semantic: string, components: number) => ({ semantic, components, type: pc.TYPE_FLOAT32 });
    this.atlas = new pc.Texture(device, { name: "Pictures of snow in the air", width: side, height: side, format: pc.PIXELFORMAT_R8, mipmaps: true, levels: [painted ??= paintSnow()],
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
    this.material = this.look(); this.material.update();
    const format = new pc.VertexFormat(device, [part(pc.SEMANTIC_POSITION, 3), part(pc.SEMANTIC_NORMAL, 3), part(pc.SEMANTIC_TEXCOORD0, 2), part(pc.SEMANTIC_COLOR, 4)]);
    this.vertices = new pc.VertexBuffer(device, format, limit * 4, { usage: pc.BUFFER_DYNAMIC });
    this.data = new Float32Array(this.vertices.lock() as ArrayBuffer);
    for (let v = 0; v < limit * 4; v++) this.data.set([towards.x, towards.y, towards.z], v * CORNER + 3);
    const order = new Uint16Array(limit * 6);
    for (let i = 0; i < limit; i++) order.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6);
    this.indices = new pc.IndexBuffer(device, pc.INDEXFORMAT_UINT16, order.length, pc.BUFFER_STATIC, order.buffer);
  }
  /** A material that shows the pictures, in the light and the shadows of the scene. */
  look() {
    const m = new pc.StandardMaterial();
    m.name = this.name; m.diffuse.set(1, 1, 1); m.diffuseVertexColor = true; m.specular.set(0, 0, 0); m.gloss = 0;
    m.opacityMap = this.atlas; m.opacityMapChannel = "r"; m.opacityVertexColor = true; m.opacityVertexColorChannel = "a"; m.alphaTest = .004;
    m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE; m.opacityShadowDither = pc.DITHER_BAYER8;
    return m;
  }
  /** What draws the first pictures with a material. */
  instance(material: pc.Material, node?: pc.GraphNode) {
    const m = new pc.Mesh(this.device); m.vertexBuffer = this.vertices; m.indexBuffer = [this.indices]; m.aabb = new pc.BoundingBox();
    m.primitive = [{ type: pc.PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: 0, indexed: true }];
    return new pc.MeshInstance(m, material, node);
  }
  /** Sends the first pictures to the graphics card: how many each instance shows. */
  send(shown: readonly (readonly [pc.MeshInstance, number])[]) {
    this.vertices.unlock();
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], end = Math.max(...shown.map(([, n]) => n)) * 4 * CORNER, { data } = this;
    for (let o = 0; o < end; o += CORNER) for (let k = 0; k < 3; k++) { const v = data[o + k]; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; }
    const box = new pc.BoundingBox(); if (end) box.setMinMax(new pc.Vec3(low), new pc.Vec3(high));
    for (const [instance, count] of shown) { instance.mesh!.primitive[0].count = count * 6; instance.mesh!.aabb = box; instance.visible = count > 0; }
  }
  destroy() { this.material.destroy(); this.atlas.destroy(); }
}

/** Speed of a camera between two images. A pause holds it; a cut has none. */
export class Pan {
  readonly speed = new pc.Vec3();
  private last?: pc.Vec3;
  follow(eye: pc.Vec3, seconds: number) {
    if (!(seconds > 0)) return;
    const last = this.last ?? eye;
    if (last.distance(eye) > 80 * seconds) this.speed.set(0, 0, 0); else this.speed.sub2(eye, last).mulScalar(1 / seconds);
    this.last = eye.clone();
  }
  reset() { this.last = undefined; this.speed.set(0, 0, 0); }
}
/** Time (s) the shutter of the camera is open. */
export const SHUTTER = 1 / 320;
