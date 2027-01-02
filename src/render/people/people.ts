import * as pc from "playcanvas";
import type { Quality } from "../../game/types";
import { magnified } from "../lens";
import { CAST, STAFF, UNIFORM, packed, type Clothes, type Who } from "./cast";
import type { Motions, Move } from "./motion";
import { shadePeople } from "./shader";

export const PEOPLE_URL = "assets/people/people.glb", MOTIONS_URL = "assets/people/people-motion.bin";
/** How far from the camera (m) people are drawn in full, then lighter, then with a few hundred triangles, then with a hundred. */
export const PEOPLE_RANGE: Record<Quality, readonly [full: number, light: number, small: number, all: number]> = {
  low: [0, 20, 60, 170], medium: [9, 34, 90, 260], high: [13, 46, 120, 340], ultra: [20, 70, 160, 420],
};
/** The staff at the start is filmed from closer than any spectator. */
const FILMED = 9;
/** Everyone is chosen again when the camera has moved this far (m), or turned this much (cosine). */
const MOVED = 1.5, TURNED = Math.cos(.04), ZOOMED = 1.1;
/** Numbers for one person on the graphics card, versions of each performer, and the place of the head among the bones. */
export const LEVELS = 4;
const FLOATS = 16, HEAD = 5;
const STAFFED = new Set<string>(STAFF);

export interface Place { x: number; y: number; z: number; /** Radians, 0 facing +Z. */ yaw: number }
export interface Manner {
  clothes?: Clothes; size?: number;
  /** Share of the turn of the head and shoulders toward the racer, 0 to 1. */
  watch?: number;
  /** Metres from which this person cheers the racer who comes; 0 for never. */
  reach?: number;
}

/** One person of the scene: a performer, in a place, with clothes and a gesture of their own. */
export class Person {
  readonly data = new Float32Array(FLOATS);
  readonly kind: number;
  /** Out of the scene for now. */
  shown = true;
  private next: { move: Move; from: number; over: number } | null = null;
  private playing: string;

  constructor(readonly who: Who, private readonly moves: Record<string, Move>, place: Place, manner: Manner, seed: number, private readonly fps: number) {
    this.kind = CAST.indexOf(who);
    const own = (seed * 7919) % 1, wear = manner.clothes ?? UNIFORM[who as keyof typeof UNIFORM], alone = "calm" in moves;
    this.playing = alone ? "calm" : "idle";
    const first = moves[this.playing], second = moves.cheer ?? first;
    this.data.set([place.x, place.y, place.z, place.yaw, first.first, first.rows, seed * first.rows, second.first, second.rows, own * second.rows,
      alone && manner.reach ? -(Math.floor(manner.reach) + .02 + .96 * ((seed * 104729) % 1)) : 0, manner.watch ?? 1,
      packed(wear.jacket), packed(wear.trousers), packed(wear.hat), manner.size ?? 1]);
  }
  get x() { return this.data[0]; }
  get y() { return this.data[1]; }
  get z() { return this.data[2]; }
  get gesture() { return this.playing; }
  /** How many recorded motions they know. */
  get gestures() { return Object.keys(this.moves).length; }
  move(place: Place) { this.data.set([place.x, place.y, place.z, place.yaw]); }

  /** Another gesture, from now on. `time`: seconds; `fade`: how long the change takes. */
  play(name: string, time: number, fade = .42) {
    const move = this.moves[name], image = time * this.fps;
    if (!move || name === this.playing) return false;
    this.settle();
    this.playing = name;
    // A gesture starts from its beginning, except those that last.
    this.data.set([move.first, move.rows, -image, 0], 7);
    this.next = { move, from: time, over: Math.max(fade, 1e-3) };
    return true;
  }
  /** A gesture led by hand, such as a step: `image` of the motion now. */
  lead(name: string, image: number, time: number) {
    const move = this.moves[name];
    if (!move) return;
    this.next = null; this.playing = name;
    this.data.set([move.first, move.rows, image - time * this.fps], 4);
    this.data[10] = 0;
  }
  private settle() {
    if (!this.next) return;
    this.data.copyWithin(4, 7, 10);
    this.data[10] = 0;
    this.next = null;
  }
  /** Moves the change of gesture on. True while one is under way. */
  update(time: number) {
    if (!this.next) return false;
    const t = (time - this.next.from) / this.next.over;
    if (t >= 1) this.settle(); else this.data[10] = Math.max(1e-4, t * t * (3 - 2 * t));
    return true;
  }
}

interface Lot { mesh: pc.Mesh; staff: boolean; level: number; people: Person[]; room: number; data: Float32Array; buffer: pc.VertexBuffer; instance: pc.MeshInstance }
export interface PeopleFile { meshes: Map<string, pc.Mesh>; public: pc.StandardMaterial; staff: pc.StandardMaterial; motions: Motions }

/** Everybody who stands around the piste: public, judges, workers and staff.
 * One draw call per performer and distance; the gestures play on the graphics
 * card, from a table that holds every recorded motion. */
export class People {
  readonly root = new pc.Entity("People around the piste");
  readonly folk: Person[] = [];
  private readonly lots: Lot[] = [];
  private readonly materials: pc.StandardMaterial[] = [];
  private table: pc.Texture | null = null;
  private readonly eye = new pc.Vec3(1e9, 0, 0);
  private readonly look = new Float32Array(3);
  private readonly racer = new Float32Array(3);
  private time = 0;
  private changed = true;
  private zoom = 1;
  private stop: (() => void) | null = null;

  constructor(private readonly app: pc.AppBase, private readonly quality: Quality, private readonly file: PeopleFile) {}

  /** Adds somebody. `seed`, 0 to 1, sets them apart from the others. */
  add(who: Who, place: Place, manner: Manner = {}, seed = Math.random()) {
    const known = this.file.motions.people[who];
    if (!known) return null;
    const person = new Person(who, known.moves, place, manner, seed, this.file.motions.fps);
    this.folk.push(person);
    this.changed = true;
    return person;
  }
  /** Where the middle of somebody's head is now. */
  headOf(p: Person) {
    const { table, bones, fps, people } = this.file.motions, d = p.data, { head, rest } = people[p.who], at = [0, 0, 0];
    const joint = (rest * bones + HEAD) * 8 + 4, off = new pc.Vec3(head[0] - table[joint], head[1] - table[joint + 1], head[2] - table[joint + 2]);
    const add = (first: number, rows: number, delay: number, share: number) => {
      if (share <= 0) return;
      const image = Math.floor(((this.time * fps + delay) % rows + rows) % rows), k = ((first + image) * bones + HEAD) * 8;
      const turned = new pc.Quat(table[k], table[k + 1], table[k + 2], table[k + 3]).transformVector(off, new pc.Vec3());
      at[0] += share * (turned.x + table[k + 4]); at[1] += share * (turned.y + table[k + 5]); at[2] += share * (turned.z + table[k + 6]);
    };
    const other = Math.max(0, d[10]), c = Math.cos(d[3]) * d[15], s = Math.sin(d[3]) * d[15];
    add(d[4], d[5], d[6], 1 - other); add(d[7], d[8], d[9], other);
    return new pc.Vec3(d[0] + at[0] * c + at[2] * s, d[1] + at[1] * d[15], d[2] - at[0] * s + at[2] * c);
  }
  walk(who: Who) { return this.file.motions.people[who]?.moves.walk ?? null; }
  get fps() { return this.file.motions.fps; }

  /** Once everybody is there. */
  build() {
    const device = this.app.graphicsDevice, { motions } = this.file;
    const table = this.table = new pc.Texture(device, {
      name: "Recorded motions of the people", width: motions.bones * 2, height: motions.rows, format: pc.PIXELFORMAT_RGBA32F, mipmaps: false,
      minFilter: pc.FILTER_NEAREST, magFilter: pc.FILTER_NEAREST, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, levels: [motions.table],
    });
    const dress = (from: pc.StandardMaterial, name: string) => {
      const m = from.clone();
      m.name = name;
      // The sheet of tints comes as the occlusion map of the file.
      m.setParameter("people_tint", m.aoMap!);
      m.aoMap = null;
      m.setParameter("people_motion", table);
      m.setParameter("people_time", 0);
      m.setParameter("people_racer", this.racer);
      m.useMetalness = true; m.metalness = 0;
      if (this.quality === "low") { m.normalMap = null; m.useSkybox = false; }
      shadePeople(m, device);
      m.update();
      this.materials.push(m);
      return m;
    };
    const skins = { public: dress(this.file.public, "People: public"), staff: dress(this.file.staff, "People: staff") };
    const many = new Map<number, number>();
    for (const p of this.folk) many.set(p.kind, (many.get(p.kind) ?? 0) + 1);
    const format = pc.VertexFormat.getDefaultInstancingFormat(device), shadows = this.quality !== "low";
    this.root.addComponent("render", { castShadows: shadows, receiveShadows: true });
    for (const [kind, room] of many) for (let level = 0; level < LEVELS; level++) {
      const mesh = this.file.meshes.get(`${CAST[kind]}_${level}`);
      if (!mesh) continue;
      const staff = STAFFED.has(CAST[kind]), data = new Float32Array(room * FLOATS), buffer = new pc.VertexBuffer(device, format, room, { usage: pc.BUFFER_DYNAMIC, data: data.buffer });
      // Far away, one sheet holds everybody.
      const instance = new pc.MeshInstance(mesh, staff && level < 2 ? skins.staff : skins.public, this.root);
      instance.setInstancing(buffer, true);
      instance.setParameter("people_rest", motions.people[CAST[kind]].rest);
      this.lots[kind * LEVELS + level] = { mesh, staff, level, people: [], room, data, buffer, instance };
    }
    this.root.render!.meshInstances = this.lots.filter(Boolean).map(lot => lot.instance);
    for (const lot of this.lots) if (lot) { lot.instance.castShadows = shadows && lot.level < 2; lot.instance.visible = false; }
    this.app.root.addChild(this.root);
  }

  /** `x`, `z`: the racer; `race`: 0 while they wait at the start, 1 from then on. */
  update(dt: number, x: number, z: number, race: number) {
    this.time += dt;
    this.racer[0] = x; this.racer[1] = z; this.racer[2] = race;
    for (const p of this.folk) if (p.update(this.time)) this.changed = true;
    for (const m of this.materials) { m.setParameter("people_time", this.time * this.fps); m.setParameter("people_racer", this.racer); }
  }
  /** Seconds since the scene was built, for gestures. */
  get now() { return this.time; }
  /** Tells that somebody was moved or plays something else. */
  touch() { this.changed = true; }

  /** Sorts everybody by distance. `spread`: half of what the camera sees, across (radians). `zoom`: how many times
   * nearer its lens brings them. */
  select(camera: pc.Vec3, ahead: pc.Vec3, spread = .8, zoom = 1) {
    const l = Math.hypot(ahead.x, ahead.z) || 1, x = ahead.x / l, z = ahead.z / l;
    if (!this.changed && camera.distance(this.eye) < MOVED && x * this.look[0] + z * this.look[1] > TURNED && zoom < this.zoom * ZOOMED && zoom > this.zoom / ZOOMED) return;
    this.changed = false; this.zoom = zoom;
    this.eye.copy(camera);
    const cos = Math.cos(Math.min(1.45, spread + .1)), [full, light, small, all] = PEOPLE_RANGE[this.quality];
    this.look[0] = x; this.look[1] = z; this.look[2] = cos;
    for (const lot of this.lots) if (lot) lot.people.length = 0;
    for (const p of this.folk) {
      if (!p.shown) continue;
      const dx = p.x - camera.x, dz = p.z - camera.z, far = Math.hypot(dx, dz, p.y + 1 - camera.y), away = far / zoom;
      // Behind the camera only those stay whose shadow may fall in the picture.
      if (away > all || dx * x + dz * z < cos * far - 7) continue;
      const lot = p.kind * LEVELS;
      this.lots[lot + (away < Math.max(full, STAFFED.has(p.who) ? FILMED : 0) ? 0 : away < light ? 1 : away < small ? 2 : 3)]?.people.push(p);
    }
    const low = new pc.Vec3(), high = new pc.Vec3(), box = new pc.BoundingBox();
    for (const lot of this.lots) {
      if (!lot) continue;
      lot.instance.visible = lot.people.length > 0;
      lot.instance.instancingCount = lot.people.length;
      if (!lot.people.length) continue;
      low.set(Infinity, Infinity, Infinity); high.set(-Infinity, -Infinity, -Infinity);
      lot.people.forEach((p, n) => {
        lot.data.set(p.data, n * FLOATS);
        low.set(Math.min(low.x, p.x - 1.4), Math.min(low.y, p.y - .2), Math.min(low.z, p.z - 1.4));
        high.set(Math.max(high.x, p.x + 1.4), Math.max(high.y, p.y + 2.8), Math.max(high.z, p.z + 1.4));
      });
      box.setMinMax(low, high);
      lot.instance.setCustomAabb(box);
      lot.buffer.setData(lot.data.buffer as ArrayBuffer);
    }
  }

  /** Keeps those around `camera` drawn in detail, from now on. */
  follow(camera: pc.Entity) {
    this.stop?.();
    const each = () => {
      const lens = camera.camera!;
      this.select(camera.getPosition(), camera.forward, Math.atan(Math.tan(lens.fov * Math.PI / 360) * lens.aspectRatio), magnified(lens));
    };
    this.app.on("prerender", each);
    this.stop = () => { this.app.off("prerender", each); };
  }

  /** People drawn now at each distance, and triangles in them. */
  get detail() {
    const people = new Array<number>(LEVELS).fill(0);
    let triangles = 0;
    for (const lot of this.lots) if (lot) { people[lot.level] += lot.people.length; triangles += lot.people.length * lot.mesh.primitive[0].count / 3; }
    return { people, triangles };
  }

  destroy() {
    this.stop?.();
    this.root.destroy();
    for (const lot of this.lots) lot?.buffer.destroy();
    for (const m of this.materials) m.destroy();
    this.table?.destroy();
  }
}

/** The performers of the file by name, their two sheets and what they do. */
export function peopleFile(asset: pc.Asset | null, motions: Motions | null): PeopleFile | null {
  const file = (asset?.resource as pc.ContainerResource | undefined)?.instantiateRenderEntity();
  if (!file || !motions) return null;
  const meshes = new Map<string, pc.Mesh>(), skins = new Map<string, pc.StandardMaterial>();
  for (const part of file.findComponents("render") as pc.RenderComponent[]) {
    const { mesh, material } = part.meshInstances[0];
    meshes.set(part.entity.name, mesh!);
    skins.set(material!.name, material as pc.StandardMaterial);
  }
  file.destroy();
  const crowd = skins.get("People crowd"), staff = skins.get("People staff") ?? crowd;
  return crowd && staff ? { meshes, public: crowd, staff, motions } : null;
}
