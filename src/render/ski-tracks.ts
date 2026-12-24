import * as pc from "playcanvas";
import { ACROSS, type HeightAt, type Row } from "../game/ski-track";
import type { Quality } from "../game/types";
import { rng } from "./geometry";

/* Lays on the piste what the skis leave on it (docs/NEIGE_PROJETEE.md): ribbons
 * whose normals carry the relief, so that the sun draws the groove and the bank.
 * A lane, one per ski, is a ring of short pieces: only the piece in progress is
 * sent to the graphics card again, and the camera skips those it cannot see. */

/** Points along a piece, and distance between them (m). */
const ROWS = 48, STEP = .3;
/** Pieces kept behind each ski: about 14 m each. */
const KEPT: Record<Quality, number> = { low: 5, medium: 9, high: 14, ultra: 20 };
/** Height over the piste (m), so that neither goes through the other. */
const LIFT = .015;
const VERTEX = 12;
/** Colours (linear): packed snow of the groove, loose snow of the bank and of the crumbs. */
const PACKED = [.80, .85, .91], LOOSE = [.88, .91, .95];
/** What is left of the sun's colour in the shadow of the mountains, as on the piste. */
export const SHADED = [.68, .75, .87];

/** Left half: snow brushed along the way of the ski, opaque. Right half: crumbs, thinner and thinner. */
function paint(): Uint8Array {
  const side = 256, out = new Uint8Array(side * side * 4).fill(255), r = rng(271), put = (x: number, y: number, v: number, channel: number) => { out[(((y + side) % side) * side + x) * 4 + channel] = v; };
  const stripe = Float32Array.from({ length: side }, r), blot = Float32Array.from({ length: 1024 }, r);
  for (let y = 0; y < side; y++) for (let x = 0; x < side / 2; x++) {
    const j = Math.floor(y / 8), t = (y % 8) / 8, slow = blot[(j * 37 + (x >> 2)) & 1023] * (1 - t) + blot[(((j + 1) % 32) * 37 + (x >> 2)) & 1023] * t;
    const v = Math.round(255 * (.86 + .09 * stripe[x] + .05 * slow)); for (let c = 0; c < 3; c++) put(x, y, v, c);
  }
  for (let y = 0; y < side; y++) for (let x = side / 2; x < side; x++) put(x, y, 0, 3);
  for (let n = 0; n < 900; n++) {
    const away = r() ** 1.7, cx = side * (.56 + .40 * away), cy = r() * side, size = 1 + 3.4 * r() ** 4 * (1 - .5 * away), shape = r() * 6.28;
    for (let y = Math.floor(cy - size - 1); y <= cy + size + 1; y++) for (let x = Math.max(side / 2 + 4, Math.floor(cx - size - 1)); x <= Math.min(side - 3, cx + size + 1); x++) {
      const dx = x - cx, dy = y - cy, edge = size * (.8 + .3 * Math.cos(2 * Math.atan2(dy, dx) + shape)), v = Math.max(0, Math.min(1, edge - Math.hypot(dx, dy) + .6)), k = (((y + side) % side) * side + x) * 4 + 3;
      if (255 * v > out[k]) out[k] = Math.round(255 * v);
    }
  }
  return out;
}

interface Piece { vertices: pc.VertexBuffer; data: Float32Array; instance: pc.MeshInstance; rows: number }
interface Point { x: number; z: number }

class Lane {
  readonly pieces: Piece[];
  private now = 0;
  private last?: Point;
  private side = 1;
  private along = 0;
  /** Does the next row begin a track? Is the last one only for this drawing? */
  private start = true; private loose = false;
  constructor(device: pc.GraphicsDevice, material: pc.Material, format: pc.VertexFormat, indices: pc.IndexBuffer, count: number) {
    this.pieces = Array.from({ length: count }, () => {
      const vertices = new pc.VertexBuffer(device, format, ROWS * ACROSS, { usage: pc.BUFFER_DYNAMIC }), mesh = new pc.Mesh(device);
      mesh.vertexBuffer = vertices; mesh.indexBuffer = [indices]; mesh.aabb = new pc.BoundingBox();
      mesh.primitive = [{ type: pc.PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: 0, indexed: true }];
      const instance = new pc.MeshInstance(mesh, material); instance.visible = false;
      return { vertices, data: new Float32Array(vertices.lock() as ArrayBuffer), instance, rows: 0 };
    });
  }
  clear() { for (const p of this.pieces) { p.rows = 0; p.instance.visible = false; } this.now = 0; this.last = undefined; this.start = true; this.loose = false; }
  /** Ends the track: nothing joins it to the next one. */
  stop() {
    if (!this.last) return;
    const p = this.pieces[this.now]; this.last = undefined; this.start = true; this.loose = false;
    for (let j = 0; j < ACROSS && p.rows > 1; j++) p.data[((p.rows - 1) * ACROSS + j) * VERTEX + 11] = 0;
    this.send(p);
  }
  /** Goes on to `to` with the cut `row` across the way: `side` is the side of the
   * way (+1: its left) that the snow goes to. `firm`: it has really changed. */
  go(to: Point, side: number, firm: boolean, row: Row, heightAt: HeightAt, light: number) {
    if (side !== this.side && (firm || this.start)) { this.stop(); this.side = side; }
    const from = this.last, dx = to.x - (from?.x ?? to.x), dz = to.z - (from?.z ?? to.z), way = Math.hypot(dx, dz);
    if (!from || way > 12) { this.stop(); this.last = { x: to.x, z: to.z }; return; }
    if (way < .02) return;
    const lx = this.side * dz / way, lz = -this.side * dx / way, rows = this.start ? 2 : 1;
    let p = this.pieces[this.now];
    if (this.loose) p.rows--;
    if (p.rows + rows > ROWS) {
      // The next piece begins where this one ends.
      const end = p.data.slice((p.rows - 1) * ACROSS * VERTEX, p.rows * ACROSS * VERTEX), joined = !this.start;
      this.now = (this.now + 1) % this.pieces.length; p = this.pieces[this.now]; p.rows = joined ? 1 : 0;
      if (joined) p.data.set(end);
    }
    if (this.start) this.write(p, from, lx, lz, row, heightAt, light, this.along, 0);
    this.write(p, to, lx, lz, row, heightAt, light, this.along + way, 1);
    this.start = false; this.loose = way < STEP;
    if (!this.loose) { this.along += way; this.last = { x: to.x, z: to.z }; }
    this.send(p);
  }
  private write(p: Piece, at: Point, lx: number, lz: number, row: Row, heightAt: HeightAt, light: number, along: number, cover: number) {
    const h = heightAt(at.x, at.z), gx = (heightAt(at.x + .4, at.z) - h) / .4, gz = (heightAt(at.x, at.z + .4) - h) / .4, up = 1 / Math.hypot(1, gx, gz), rise = gx * lx + gz * lz, w = 1 / Math.hypot(1, rise), d = p.data;
    let o = p.rows++ * ACROSS * VERTEX;
    for (let j = 0; j < ACROSS; j++) {
      const u = row.at[j], x = at.x + lx * u, z = at.z + lz * u, cos = Math.cos(row.lean[j]) * up, sin = Math.sin(row.lean[j]) * w, crumbs = j >= ACROSS - 2, tint = j >= 4 ? LOOSE : PACKED;
      d[o] = x; d[o + 1] = heightAt(x, z) + LIFT + (j === 4 || j === 5 ? row.high : 0); d[o + 2] = z;
      d[o + 3] = -gx * cos + lx * sin; d[o + 4] = cos + rise * sin; d[o + 5] = -gz * cos + lz * sin;
      d[o + 6] = crumbs ? (j === ACROSS - 2 ? .56 : .97) : .02 + .2 * (u - row.at[0]); d[o + 7] = along / (crumbs ? 1.1 : 2);
      for (let k = 0; k < 3; k++) d[o + 8 + k] = tint[k] * (SHADED[k] + (1 - SHADED[k]) * light);
      d[o + 11] = cover * row.cover[j]; o += VERTEX;
    }
  }
  private send({ instance, data, rows, vertices }: Piece) {
    const mesh = instance.mesh!, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    vertices.unlock(); instance.visible = rows > 1; mesh.primitive[0].count = Math.max(0, rows - 1) * QUADS.length * 6;
    for (let v = 0; v < rows * ACROSS; v++) for (let c = 0; c < 3; c++) { const q = data[v * VERTEX + c]; if (q < low[c]) low[c] = q; if (q > high[c]) high[c] = q; }
    if (rows) { const box = new pc.BoundingBox(); box.setMinMax(new pc.Vec3(low), new pc.Vec3(high)); mesh.aabb = box; }
  }
}
/** Strips between the points of a row: the relief, then the crumbs. */
const QUADS = [0, 1, 2, 3, 4, 5, 7];

export class SkiTracks {
  readonly entity = new pc.Entity("Tracks of the skis");
  readonly lanes: Lane[];
  private readonly material = new pc.StandardMaterial();
  private readonly texture: pc.Texture;
  private readonly indices: pc.IndexBuffer;

  constructor(app: pc.AppBase, parent: pc.Entity, quality: Quality, lanes: number) {
    const device = app.graphicsDevice, m = this.material;
    this.texture = new pc.Texture(device, { name: "Brushed snow and crumbs", width: 256, height: 256, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, levels: [paint()], anisotropy: 8,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_REPEAT });
    m.name = "Tracks of the skis"; m.diffuse.set(1, 1, 1); m.diffuseVertexColor = true; m.diffuseMap = this.texture; m.specular.set(0, 0, 0); m.gloss = 0;
    m.opacityMap = this.texture; m.opacityMapChannel = "a"; m.opacityVertexColor = true; m.opacityVertexColorChannel = "a";
    m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.cull = pc.CULLFACE_NONE; m.depthBias = -1; m.slopeDepthBias = -1; m.update();
    const part = (semantic: string, components: number) => ({ semantic, components, type: pc.TYPE_FLOAT32 });
    const format = new pc.VertexFormat(device, [part(pc.SEMANTIC_POSITION, 3), part(pc.SEMANTIC_NORMAL, 3), part(pc.SEMANTIC_TEXCOORD0, 2), part(pc.SEMANTIC_COLOR, 4)]);
    const order = Uint16Array.from({ length: (ROWS - 1) * QUADS.length * 6 }, (_, n) => {
      const q = Math.floor(n / 6), a = Math.floor(q / QUADS.length) * ACROSS + QUADS[q % QUADS.length]; return a + [0, ACROSS, 1, 1, ACROSS, ACROSS + 1][n % 6];
    });
    this.indices = new pc.IndexBuffer(device, pc.INDEXFORMAT_UINT16, order.length, pc.BUFFER_STATIC, order.buffer);
    this.lanes = Array.from({ length: lanes }, () => new Lane(device, m, format, this.indices, KEPT[quality]));
    this.entity.addComponent("render", { meshInstances: this.lanes.flatMap(l => l.pieces.map(p => p.instance)), castShadows: false });
    parent.addChild(this.entity);
  }
  reset() { for (const lane of this.lanes) lane.clear(); }
  destroy() { this.entity.destroy(); this.material.destroy(); this.texture.destroy(); }
}
