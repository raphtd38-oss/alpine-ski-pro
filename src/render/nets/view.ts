import * as pc from "playcanvas";
import { gradient, terrainHeight } from "../../game/course";
import { safetyNet } from "../../game/finish-compound";
import { BAY, FLOWN, NET_HIGH, NET_NEAR, NET_STEP, netRows } from "../../game/soft-net";
import type { Course, Quality } from "../../game/types";
import { SHADE_ON_SNOW } from "../geometry";
import { magnified } from "../lens";
import type { Striking } from "../racer/striking";
import { hangRow, LEVELS, NET_TALL, NetCloth, type Body, type HungRow } from "./cloth";
import poleModel from "./pole.json";
import { weave, wideFor } from "./shader";

/* The nets down the piste (docs/FILETS_SOUPLES.md). At rest they are two still meshes for each stretch of the
 * course, the netting and its shade on the snow. What the racer has moved is cut out of them and drawn anew at each
 * picture from the sheet of cloth.ts, with its poles, bent as they are. */

/** Metres of the course in one still mesh, and points of a row in one piece of it. */
const STRETCH = 114, PIECE = 60;
/** A pole is modelled up to this far from the eye; from there on it is a stripe of the netting (m). */
const MODELLED = 45, STRIPES = [36, 44] as const;
/** The same through a long lens (lens.ts), up to this many times farther. */
const LONGEST_LENS = 7;
/** The shade of the nets is drawn up to this far (m): further on the snow is seen too flat to show it. */
const SHADED = 230;
/** Points of a row on either side of the racer where the sheet is drawn rounded, and how much finer. */
const ROUNDED = 18, FINER = 3, FINE = 2;
/** Poles stand this far behind their net: it hangs in their hooks (m). */
const BEHIND = .036;
/** The part of a pole that was in the snow comes out with it (m, model and real). */
const FOOT = .06, SPIKE = .5;
/** Poles that can be drawn bent at once. */
const BENT = 72;
/** A racer who comes from nowhere is brought into the net from here (m), in this many steps (1/60 s). */
const SWEEP = 2.5, SWEEPS = 40;

interface Spot { x: number; z: number; height?: number }
type Ground = (x: number, z: number) => number;
type Eye = { x: number; y: number; z: number };
/** One still mesh: its triangles, by piece of row, which can be taken out. */
interface Still { instance: pc.MeshInstance; buffer: pc.IndexBuffer; order: Uint16Array; shown: Uint16Array; middle: pc.Vec3; dirty: boolean }
interface Piece { net: Still; shade?: Still; netAt: number; shadeAt: number }

const VERTEX = 10, POLE_POINTS = poleModel.place.length / 3;
/** Points one above the other in the shade: the snow under it is not flat. */
const SHADE_LEVELS = 5, SHADE_EACH = 2;

const layout = (device: pc.GraphicsDevice) => new pc.VertexFormat(device, [
  { semantic: pc.SEMANTIC_POSITION, components: 3, type: pc.TYPE_FLOAT32 }, { semantic: pc.SEMANTIC_NORMAL, components: 3, type: pc.TYPE_FLOAT32 }, { semantic: pc.SEMANTIC_COLOR, components: 4, type: pc.TYPE_FLOAT32 }]);

/** A mesh that is written again at each picture. */
class Moving {
  readonly instance: pc.MeshInstance; data: Float32Array; order: Uint32Array; points = 0; corners = 0;
  private readonly vertices: pc.VertexBuffer; private readonly indices: pc.IndexBuffer; private readonly box = new pc.BoundingBox();
  constructor(device: pc.GraphicsDevice, material: pc.Material, room: number, corners: number) {
    this.data = new Float32Array(room * VERTEX); this.order = new Uint32Array(corners);
    this.vertices = new pc.VertexBuffer(device, layout(device), room, { usage: pc.BUFFER_DYNAMIC });
    this.indices = new pc.IndexBuffer(device, pc.INDEXFORMAT_UINT32, corners, pc.BUFFER_DYNAMIC);
    const mesh = new pc.Mesh(device); mesh.vertexBuffer = this.vertices; mesh.indexBuffer = [this.indices];
    mesh.primitive = [{ type: pc.PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: 0, indexed: true }];
    this.instance = new pc.MeshInstance(mesh, material); this.instance.visible = false; this.instance.castShadows = false;
  }
  clear() { this.points = this.corners = 0; }
  room(points: number, corners: number) { return (this.points + points) * VERTEX <= this.data.length && this.corners + corners <= this.order.length; }
  point(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number, a: number) {
    const { data } = this; let o = this.points++ * VERTEX;
    data[o++] = x; data[o++] = y; data[o++] = z; data[o++] = nx; data[o++] = ny; data[o++] = nz; data[o++] = r; data[o++] = g; data[o++] = b; data[o] = a;
  }
  send() {
    const { data, points, corners, instance, box } = this; instance.visible = corners > 0; if (!corners) return;
    new Float32Array(this.vertices.lock() as ArrayBuffer).set(data.subarray(0, points * VERTEX)); this.vertices.unlock();
    new Uint32Array(this.indices.lock() as ArrayBuffer).set(this.order.subarray(0, corners)); this.indices.unlock();
    const least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < points * VERTEX; k += VERTEX) for (let e = 0; e < 3; e++) { least[e] = Math.min(least[e], data[k + e]); most[e] = Math.max(most[e], data[k + e]); }
    box.setMinMax(new pc.Vec3(least), new pc.Vec3(most));
    instance.mesh!.primitive[0].count = corners; instance.setCustomAabb(box);
  }
}

/** Curve through four points one apart, at `u` between the two in the middle. */
const curve = (a: number, b: number, c: number, d: number, u: number) => b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));

export class SafetyNets {
  readonly entity = new pc.Entity("Safety nets");
  private readonly hung: HungRow[]; private readonly pieces: Piece[][]; private readonly still: { net: Still[]; shade: Still[] } = { net: [], shade: [] };
  private readonly cloths = new Map<number, NetCloth>(); private readonly cut = new Map<number, [number, number]>();
  private readonly moved: Moving; private readonly shadeMoved?: Moving; private readonly bent?: Moving;
  private readonly poles?: { instance: pc.MeshInstance; buffer: pc.VertexBuffer; data: Float32Array };
  private readonly ground: Ground; private was?: [number, number]; private fresh = false; private eye?: pc.Entity; private zoom = 1;

  /** `sun`: way to the sun, if it throws a shade. */
  constructor(private readonly app: pc.AppBase, parent: pc.Entity, private readonly course: Course, quality: Quality, private readonly sun: readonly [number, number, number] | null, private readonly materials: { netting: pc.StandardMaterial; shade: pc.StandardMaterial; pole: pc.StandardMaterial }) {
    const device = app.graphicsDevice, simple = quality === "low"; this.ground = (x, z) => terrainHeight(x, z, course);
    weave(materials.netting, "netting"); weave(materials.shade, "shade"); materials.netting.setParameter("netStripes", simple ? [-2, -1] : [...STRIPES]);
    this.hung = netRows(course).map((row, i) => hangRow(row, i, this.ground));
    if (simple) this.sun = null;
    this.pieces = this.hung.map(() => []); this.hang(device);
    this.moved = new Moving(device, materials.netting, 16000, 90000);
    if (this.sun) { this.shadeMoved = new Moving(device, materials.shade, 9000, 50000); this.shadeMoved.instance.drawBucket = SHADE_ON_SNOW; }
    if (!simple) {
      this.bent = new Moving(device, materials.pole, BENT * POLE_POINTS, BENT * poleModel.index.length);
      const mesh = new pc.Mesh(device), colours = poleModel.colour.flatMap(c => [...poleModel.colours[c], 1]); mesh.setPositions(poleModel.place); mesh.setNormals(poleModel.normal); mesh.setColors(colours); mesh.setIndices(poleModel.index); mesh.update();
      const data = new Float32Array(16 * 512), buffer = new pc.VertexBuffer(device, pc.VertexFormat.getDefaultInstancingFormat(device), 512, { usage: pc.BUFFER_DYNAMIC, data: data.buffer });
      const instance = new pc.MeshInstance(mesh, materials.pole); instance.setInstancing(buffer); instance.instancingCount = 0; instance.castShadows = false; this.poles = { instance, buffer, data };
    }
    const all = [...this.still.net, ...this.still.shade].map(s => s.instance); for (const m of [this.moved, this.shadeMoved, this.bent, this.poles]) if (m) all.push(m.instance);
    this.entity.addComponent("render", { meshInstances: all, castShadows: false, receiveShadows: true }); parent.addChild(this.entity); app.on("prerender", this.look, this);
  }

  /** Place in the world of a point of a row at rest. */
  private place(h: HungRow, c: number, j: number): [number, number, number] { const k = (c * LEVELS + j) * 3, x = h.rest[k], z = h.rest[k + 2]; return [x, this.ground(x, z) + h.rest[k + 1], z]; }
  /** Where the light that passes a point meets the snow, a little over it. */
  private falls(x: number, y: number, z: number): [number, number, number] {
    const [sx, rise, sz] = this.sun!; let far = 0;
    for (let n = 0; n < 3; n++) far = Math.max(0, far + (y - far * rise - this.ground(x - far * sx, z - far * sz)) / rise);
    const gx = x - far * sx, gz = z - far * sz; return [gx, this.ground(gx, gz) + .008, gz];
  }

  /** Way straight out of the snow. */
  private upright(x: number, z: number): [number, number, number] { const [gx, gz] = gradient(x, z, this.course), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; }

  /** The nets as nobody has touched them, one mesh for each stretch of the course. */
  private hang(device: pc.GraphicsDevice) {
    const stretches = new Map<number, { row: number; from: number; to: number }[]>(), bay = NET_STEP * BAY;
    this.hung.forEach(({ row }, r) => { for (let c = 0; c + 1 < row.x.length; c += PIECE) { const k = Math.floor(row.z[c] / STRETCH), list = stretches.get(k) ?? []; list.push({ row: r, from: c, to: Math.min(row.x.length - 1, c + PIECE) }); stretches.set(k, list); } });
    for (const [, list] of [...stretches].sort((a, b) => a[0] - b[0])) {
      const net: number[] = [], netOrder: number[] = [], shade: number[] = [], shadeOrder: number[] = [], starts: [number, number][] = [];
      for (const { row, from, to } of list) {
        const h = this.hung[row]; starts.push([netOrder.length, shadeOrder.length]);
        for (let c = from; c <= to; c++) {
          const at = (c - from) * NET_STEP, n = net.length / VERTEX, out = [h.out[c * 2], 0, h.out[c * 2 + 1]];
          for (const j of [0, LEVELS - 1]) net.push(...this.place(h, c, j), ...out, at, j * NET_TALL / (LEVELS - 1), 0, 1);
          if (c < to) netOrder.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
        }
        if (this.sun) for (let c = from; c <= to; c += SHADE_EACH) {
          const low = this.place(h, c, 0), high = this.place(h, c, LEVELS - 1), a = this.place(h, Math.max(0, c - 1), 0), b = this.place(h, Math.min(h.row.x.length - 1, c + 1), 0), n = shade.length / VERTEX;
          const snow = this.upright(low[0], low[2]), wide = wideFor(this.sun, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [high[0] - low[0], high[1] - low[1], high[2] - low[2]]);
          for (let j = 0; j < SHADE_LEVELS; j++) { const t = j / (SHADE_LEVELS - 1), p = this.falls(low[0] + (high[0] - low[0]) * t, low[1] + (high[1] - low[1]) * t, low[2] + (high[2] - low[2]) * t); shade.push(...p, ...snow, (c - from) * NET_STEP, t * NET_TALL, ...wide); }
          if (c + SHADE_EACH <= to) for (let j = 0; j + 1 < SHADE_LEVELS; j++) shadeOrder.push(n + j, n + j + SHADE_LEVELS, n + j + 1, n + j + 1, n + j + SHADE_LEVELS, n + j + SHADE_LEVELS + 1);
        }
      }
      const netting = this.mesh(device, this.materials.netting, net, netOrder), shades = this.sun ? this.mesh(device, this.materials.shade, shade, shadeOrder) : undefined;
      this.still.net.push(netting); if (shades) { shades.instance.drawBucket = SHADE_ON_SNOW; this.still.shade.push(shades); }
      list.forEach(({ row, from }, i) => { this.pieces[row][from / PIECE] = { net: netting, shade: shades, netAt: starts[i][0], shadeAt: starts[i][1] }; });
    }
    if (Math.abs(PIECE * NET_STEP / bay - Math.round(PIECE * NET_STEP / bay)) > 1e-6) throw new Error("A piece of net must hold whole bays");
  }
  private mesh(device: pc.GraphicsDevice, material: pc.Material, points: number[], order: number[]): Still {
    const mesh = new pc.Mesh(device), data = Float32Array.from(points), shown = Uint16Array.from(order), box = new pc.BoundingBox();
    mesh.vertexBuffer = new pc.VertexBuffer(device, layout(device), data.length / VERTEX, { usage: pc.BUFFER_STATIC, data: data.buffer });
    const buffer = new pc.IndexBuffer(device, pc.INDEXFORMAT_UINT16, shown.length, pc.BUFFER_STATIC, shown.slice().buffer); mesh.indexBuffer = [buffer];
    mesh.primitive = [{ type: pc.PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: shown.length, indexed: true }];
    const low = new pc.Vec3(Infinity, Infinity, Infinity), high = new pc.Vec3(-Infinity, -Infinity, -Infinity), p = new pc.Vec3();
    for (let i = 0; i < data.length; i += VERTEX) { p.set(data[i], data[i + 1], data[i + 2]); low.min(p); high.max(p); }
    box.setMinMax(low, high); mesh.aabb = box;
    const instance = new pc.MeshInstance(mesh, material); instance.castShadows = false;
    return { instance, buffer, order: shown, shown: shown.slice(), middle: box.center.clone(), dirty: false };
  }

  /** Takes the points `from`..`to` of a row out of the still meshes, or puts them back. */
  private take(row: number, from: number, to: number, away: boolean) {
    for (let c = from; c < to; c++) {
      const piece = this.pieces[row][Math.floor(c / PIECE)], i = c % PIECE; if (!piece) continue;
      const cutOut = (s: Still, at: number, count: number) => { for (let k = at; k < at + count; k++) s.shown[k] = away ? 0 : s.order[k]; s.dirty = true; };
      cutOut(piece.net, piece.netAt + i * 6, 6);
      if (piece.shade) { const each = (SHADE_LEVELS - 1) * 6; cutOut(piece.shade, piece.shadeAt + Math.floor(i / SHADE_EACH) * each, each); }
    }
  }
  private send() { for (const s of [...this.still.net, ...this.still.shade]) if (s.dirty) { new Uint16Array(s.buffer.lock() as ArrayBuffer).set(s.shown); s.buffer.unlock(); s.dirty = false; } }

  /** Hangs up again all that was torn down. */
  reset() {
    for (const [row, [from, to]] of this.cut) this.take(row, from, to, false);
    this.cut.clear(); this.cloths.clear(); this.send(); for (const m of [this.moved, this.shadeMoved, this.bent]) if (m) { m.clear(); m.send(); }
  }

  /** `dt` seconds later: the racer, whom the physics has at (x, z), `height` above the snow, with his limbs as they
   * are drawn; `eye`: the camera. */
  update(dt: number, at: Spot | undefined, limbs: Striking | undefined, eye: pc.Entity) {
    if (at && limbs) {
      const again = limbs.elsewhere || !this.was;
      if (again) { this.reset(); this.fresh = true; }
      if (dt > 0 || this.fresh) this.push(dt, at, limbs);
      this.was = [at.x, at.z];
    }
    this.eye = eye;
  }
  /** Just before a picture, when the camera has its last word. */
  private look() {
    if (!this.eye) return; const from = this.eye.getPosition();
    const lens = this.eye.camera, zoom = lens ? Math.min(LONGEST_LENS, magnified(lens)) : 1, spread = lens ? Math.atan(Math.tan(lens.fov * Math.PI / 360) * lens.aspectRatio) : 1.4;
    for (const s of this.still.shade) s.instance.visible = this.beside(s, from) < SHADED * zoom;
    if (this.poles && zoom !== this.zoom) { this.zoom = zoom; this.materials.netting.setParameter("netStripes", STRIPES.map(v => v * zoom)); }
    this.stand(from, this.eye.forward, MODELLED * zoom, zoom > 1 ? Math.cos(Math.min(1.4, spread + .05)) : 0);
  }
  private beside(s: Still, eye: Eye) { const { center, halfExtents } = s.instance.mesh!.aabb; return Math.hypot(Math.max(0, Math.abs(eye.x - center.x) - halfExtents.x), Math.max(0, Math.abs(eye.z - center.z) - halfExtents.z)); }

  private push(dt: number, at: Spot, limbs: Striking) {
    const net = safetyNet(at.x, at.z, this.course), touched: number[] = [], over = (at.height ?? 0) >= NET_HIGH;
    this.hung.forEach(({ row }, r) => {
      const last = row.x.length - 1, beside = row.side === net.side && net.edge > row.out - NET_NEAR && at.z > row.z[0] - 1 && at.z < row.z[last] + 1;
      if (beside && !this.cloths.has(r) && !over && (this.fresh || net.edge < row.out + FLOWN)) this.cloths.set(r, new NetCloth(this.hung[r])); const cloth = this.cloths.get(r);
      if (cloth && (beside || cloth.moves)) touched.push(r);
    });
    if (!touched.length) { this.fresh = false; return; }
    const n = limbs.to.length, body: Body = { from: new Float64Array(n), to: new Float64Array(n), radii: limbs.radii, was: this.was ?? [at.x, at.z], at: [at.x, at.z] };
    const put = (into: Float64Array, places: Float64Array, dx: number, dz: number) => { for (let k = 0; k < n; k += 3) { const x = places[k], z = places[k + 2]; into[k] = x + dx; into[k + 1] = places[k + 1] - this.ground(x, z); into[k + 2] = z + dz; } };
    const step = (h: number) => { for (const r of touched) { const caught = net.edge > this.hung[r].row.out; body.over = over && !caught; body.takes = over && caught; this.cloths.get(r)!.step(h, body); } };
    if (this.fresh) {
      // He is there from one picture to the next, at the start or after a jump in a replay: he is led into the net as he may have come.
      const back = Math.max(0, net.edge + SWEEP);
      for (let k = 0; k < SWEEPS && net.edge > -NET_NEAR; k++) {
        const a = -back * (1 - k / SWEEPS), b = -back * (1 - (k + 1) / SWEEPS); put(body.from, limbs.to, net.nx * a, net.nz * a); put(body.to, limbs.to, net.nx * b, net.nz * b);
        body.was = [at.x + net.nx * a, at.z + net.nz * a]; body.at = [at.x + net.nx * b, at.z + net.nz * b]; step(1 / 60);
      }
      this.fresh = false;
    } else { put(body.from, limbs.from, 0, 0); put(body.to, limbs.to, 0, 0); step(dt); }
    this.draw(at);
  }

  /** Draws anew what has moved. */
  private draw(at: { x: number; z: number }) {
    this.moved.clear(); this.shadeMoved?.clear(); this.bentPoles = [];
    for (const [r, cloth] of this.cloths) {
      if (cloth.to < 0) continue;
      const last = cloth.hung.row.x.length - 1, from = Math.max(0, cloth.from - 3), to = Math.min(last, cloth.to + 3), known = this.cut.get(r);
      // The shade is cut two points at a time.
      const a = from - from % SHADE_EACH, b = Math.min(last, to + to % SHADE_EACH);
      if (!known) this.take(r, a, b, true); else { if (a < known[0]) this.take(r, a, known[0], true); if (b > known[1]) this.take(r, known[1], b, true); }
      this.cut.set(r, known ? [Math.min(a, known[0]), Math.max(b, known[1])] : [a, b]);
      const [c0, c1] = this.cut.get(r)!; this.sheet(cloth, c0, c1, at);
      for (let c = Math.ceil(c0 / BAY) * BAY; c <= c1; c += BAY) this.bentPoles.push([cloth, c]);
    }
    this.send(); this.moved.send(); this.shadeMoved?.send();
  }
  private bentPoles: [NetCloth, number][] = [];

  /** The sheet between two points of its row, finer and rounded beside the racer. */
  private sheet(cloth: NetCloth, from: number, to: number, at: { x: number; z: number }) {
    const { p, hung: { out } } = cloth, { ground, moved, shadeMoved, sun } = this, wide = LEVELS * 3; let near = from, least = Infinity;
    for (let c = from; c <= to; c++) { const k = c * wide + 3, d = (p[k] - at.x) ** 2 + (p[k + 2] - at.z) ** 2; if (d < least) { least = d; near = c; } }
    const place = (c: number, j: number, u: number, v: number, into: number[]) => {
      for (let e = 0; e < 3; e++) {
        const along = (q: number) => u === 0 ? p[(c * LEVELS + q) * 3 + e] : curve(p[(Math.max(from, c - 1) * LEVELS + q) * 3 + e], p[(c * LEVELS + q) * 3 + e], p[((c + 1) * LEVELS + q) * 3 + e], p[(Math.min(to, c + 2) * LEVELS + q) * 3 + e], u);
        const b = along(j); if (v === 0) { into[e] = b; continue; }
        const d = along(j + 1), a = j > 0 ? along(j - 1) : 2 * b - d, f = j + 2 < LEVELS ? along(j + 2) : 2 * d - b; into[e] = curve(a, b, d, f, v);
      }
    };
    // One strip after the other: rounded beside the racer, plain further away.
    for (let start = from; start < to;) {
      const round = Math.abs(start + .5 - near) <= ROUNDED, end = round ? Math.min(to, Math.max(start + 1, near + ROUNDED)) : start < near ? Math.max(start + 1, Math.min(to, near - ROUNDED)) : to;
      const fine = round ? FINER : 1, high = round ? FINE : 1, levels = (LEVELS - 1) * high + 1, columns = (end - start) * fine + 1;
      if (!moved.room(columns * levels, (columns - 1) * (levels - 1) * 6)) return;
      const first = moved.points, spot = [0, 0, 0];
      for (let i = 0; i < columns; i++) {
        const c = Math.min(end - (i === columns - 1 ? 0 : 1), start + Math.floor(i / fine)), u = i === columns - 1 ? 0 : (i % fine) / fine, along = (c + u - Math.floor(from / BAY) * BAY) * NET_STEP;
        for (let q = 0; q < levels; q++) {
          const j = Math.min(LEVELS - 1, Math.floor(q / high)), v = q === levels - 1 ? 0 : (q % high) / high; place(c, j, u, v, spot);
          moved.point(spot[0], ground(spot[0], spot[2]) + Math.max(.01, spot[1]), spot[2], out[c * 2], 0, out[c * 2 + 1], along, q / high * NET_TALL / (LEVELS - 1), 0, 1);
        }
      }
      grid(moved, first, columns, levels);
      if (sun && shadeMoved?.room(columns * levels, (columns - 1) * (levels - 1) * 6)) {
        const under = shadeMoved.points, d = moved.data, snow = this.upright(at.x, at.z);
        for (let i = 0; i < columns; i++) for (let q = 0; q < levels; q++) {
          const v = (first + i * levels + q) * VERTEX, a = (first + Math.max(0, i - 1) * levels + q) * VERTEX, b = (first + Math.min(columns - 1, i + 1) * levels + q) * VERTEX, e = (first + i * levels + Math.max(0, q - 1)) * VERTEX, f = (first + i * levels + Math.min(levels - 1, q + 1)) * VERTEX;
          const [x, y, z] = this.falls(d[v], d[v + 1], d[v + 2]), w = wideFor(sun, [d[b] - d[a], d[b + 1] - d[a + 1], d[b + 2] - d[a + 2]], [d[f] - d[e], d[f + 1] - d[e + 1], d[f + 2] - d[e + 2]]);
          shadeMoved.point(x, y, z, snow[0], snow[1], snow[2], d[v + 6], d[v + 7], w[0], w[1]);
        }
        grid(shadeMoved, under, columns, levels);
      }
      start = end;
    }
  }

  /** The poles up to `near` metres from the eye, and in front of it, within an angle of which `cos` is given: those that
   * stand as they were set are copies of one mesh, the others are bent one by one. */
  private stand(eye: Eye, ahead: Eye, near: number, cos: number) {
    const { poles, bent } = this; if (!poles || !bent) return;
    let count = 0; const { data } = poles, room = data.length / 16, flat = Math.hypot(ahead.x, ahead.z), seen = (x: number, z: number) => { const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz); return d < near && dx * ahead.x + dz * ahead.z > cos * d * flat - 3; };
    this.hung.forEach((h, r) => {
      const { row: { x, z }, out } = h, cut = this.cut.get(r), reach = PIECE * NET_STEP;
      for (let start = 0; start < x.length; start += PIECE) {
        if (Math.hypot(x[start] - eye.x, z[start] - eye.z) > near + reach) continue;
        for (let c = start; c < Math.min(x.length, start + PIECE) && count < room; c += BAY) {
          if (cut && c >= cut[0] && c <= cut[1] || !seen(x[c], z[c])) continue;
          const a = this.place(h, c, 0), b = this.place(h, c, LEVELS - 1), ox = out[c * 2], oz = out[c * 2 + 1], ux = (b[0] - a[0]) / NET_TALL, uy = (b[1] - a[1]) / NET_TALL, uz = (b[2] - a[2]) / NET_TALL, o = count++ * 16;
          // Its own x is the way out of the piste, its y the way up.
          data.set([ox, 0, oz, 0, ux, uy, uz, 0, -oz * uy, oz * ux - ox * uz, ox * uy, 0, a[0] + ox * BEHIND, a[1], a[2] + oz * BEHIND, 1], o);
        }
      }
    });
    poles.instance.instancingCount = count; poles.instance.visible = count > 0;
    if (count) { new Float32Array(poles.buffer.lock() as ArrayBuffer).set(data.subarray(0, count * 16)); poles.buffer.unlock(); }
    bent.clear(); for (const [cloth, c] of this.bentPoles) { const k = c * LEVELS * 3; if (seen(cloth.p[k], cloth.p[k + 2]) && bent.room(POLE_POINTS, poleModel.index.length)) this.bend(cloth, c, bent); } bent.send();
  }
  private bend(cloth: NetCloth, c: number, into: Moving) {
    const { p, hung: { out } } = cloth, at: number[][] = [], ox = out[c * 2], oz = out[c * 2 + 1], loose = !cloth.holds(c), first = into.points, step = NET_TALL / (LEVELS - 1), { place, normal, colour, colours, index } = poleModel;
    for (let j = 0; j < LEVELS; j++) { const k = (c * LEVELS + j) * 3; at.push([p[k] + ox * BEHIND, this.ground(p[k], p[k + 2]) + p[k + 1], p[k + 2] + oz * BEHIND]); }
    const before = at[0].map((v, e) => 2 * v - at[1][e]), after = at[LEVELS - 1].map((v, e) => 2 * v - at[LEVELS - 2][e]), line = [before, ...at, after];
    // The rings of the tube are the same few heights over and over.
    const rings = new Map<number, number[]>(), ring = (y: number) => {
      let known = rings.get(y); if (known) return known;
      const t = Math.max(0, Math.min(LEVELS - 1.001, y / step)), j = Math.floor(t), u = t - j, on = (w: number) => [0, 1, 2].map(e => curve(line[j][e], line[j + 1][e], line[j + 2][e], line[j + 3][e], w)), a = on(Math.max(0, u - .05)), b = on(Math.min(1, u + .05)), m = on(u);
      let d = b.map((v, e) => v - a[e]); const l = Math.hypot(d[0], d[1], d[2]) || 1; d = d.map(v => v / l);
      const past = y < 0 ? y * (loose ? SPIKE / FOOT : 1) : Math.max(0, y - step * (LEVELS - 1)), s = ox * d[0] + oz * d[2]; let X = [ox - s * d[0], -s * d[1], oz - s * d[2]]; const q = Math.hypot(X[0], X[1], X[2]);
      // Lying straight out it has no way out left: any way across will do.
      X = q > .05 ? X.map(v => v / q) : [-oz, 0, ox];
      known = [m[0] + d[0] * past, m[1] + d[1] * past, m[2] + d[2] * past, ...X, X[1] * d[2] - X[2] * d[1], X[2] * d[0] - X[0] * d[2], X[0] * d[1] - X[1] * d[0], ...d]; rings.set(y, known); return known;
    };
    for (let i = 0; i < POLE_POINTS; i++) {
      const x = place[i * 3], z = place[i * 3 + 2], [nx, ny, nz] = [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]], r = ring(place[i * 3 + 1]), tint = colours[colour[i]];
      into.point(r[0] + r[3] * x + r[6] * z, r[1] + r[4] * x + r[7] * z, r[2] + r[5] * x + r[8] * z, r[3] * nx + r[6] * nz + r[9] * ny, r[4] * nx + r[7] * nz + r[10] * ny, r[5] * nx + r[8] * nz + r[11] * ny, tint[0], tint[1], tint[2], 1);
    }
    for (const i of index) into.order[into.corners++] = first + i;
  }
  /** How many points of net have been moved, and poles pulled out, for the tests. */
  get state() { return [...this.cloths].map(([row, c]) => ({ row, from: c.from, to: c.to, moves: c.moves, out: c.to < 0 ? 0 : Array.from({ length: c.to - c.from + 1 }, (_, i) => c.from + i).filter(i => i % BAY === 0 && !c.holds(i)).length })); }
  destroy() { this.app.off("prerender", this.look, this); this.entity.destroy(); }
}

function grid(into: Moving, first: number, columns: number, levels: number) {
  for (let i = 0; i + 1 < columns; i++) for (let q = 0; q + 1 < levels; q++) {
    const a = first + i * levels + q, b = a + levels, { order } = into;
    order[into.corners++] = a; order[into.corners++] = b; order[into.corners++] = a + 1; order[into.corners++] = a + 1; order[into.corners++] = b; order[into.corners++] = b + 1;
  }
}
