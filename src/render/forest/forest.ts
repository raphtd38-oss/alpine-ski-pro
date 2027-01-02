import * as pc from "playcanvas";
import type { Quality } from "../../game/types";
import { magnified } from "../lens";
import { ATLAS_SIZE, CROWN_LIGHT, LOOKS, lookOf } from "./looks";
import type { Tree } from "./plan";
import type { SunWay } from "./shade";
import { shadeForest } from "./shader";

export const FOREST_URL = "assets/forest/forest.glb";
/** How far from the camera (m) the trees are drawn branch by branch. */
export const NEAR_RANGE: Record<Quality, number> = { low: 0, medium: 32, high: 44, ultra: 70 };
/** Metres of course, along Z, that one batch of distant trees covers; side of the squares of those on the painted ground. */
const BATCH = 180, SQUARE = 600;
/** The near trees are chosen again when the camera has moved this far (m), or turned this much (cosine). */
const MOVED = 2.5, TURNED = Math.cos(.06), ZOOMED = 1.15;
/** Trees that a long lens gets branch by branch, at the most. */
const MOST = 150;
const FLOATS = 16;
/** The light of the game is set for a snow that gives back .62 of it, real snow gives .88 (docs/MONTAGNES.md): this much of it reaches
 * the trees, whose colours are real, so that they stand out against the snow as they do on the painted mountains. */
const LIGHT = .7;
/** Part of the sunlight that the snow and the other trees send back into a forest, from everywhere (compared with Blender: docs/MONTAGNES.md). */
const GLOW = .13;

interface Near { instance: pc.MeshInstance; data: Float32Array; buffer: pc.VertexBuffer; trees: number[]; drawn: number }

/** The forest of a measured course: each tree is a trunk and its branches near
 * the camera, and one picture of that same tree, turned to the eye, further on. */
export class Forest {
  readonly root = new pc.Entity("Measured conifer forest");
  readonly range: number;
  private readonly near: Near[] = [];
  private readonly far: pc.StandardMaterial;
  private readonly glow = new Float32Array(3);
  private readonly daylight = new pc.Color();
  private readonly materials: pc.StandardMaterial[] = [];
  private readonly buffers: pc.VertexBuffer[] = [];
  private readonly meshes: pc.Mesh[] = [];
  private readonly looks: Uint8Array;
  private readonly tints: Float32Array;
  private readonly turns: Float32Array;
  private readonly eye = new Float32Array([1e9, 1e9, 0, 0]);
  private readonly look = new Float32Array(4);
  private zoom = 1;
  private stop: (() => void) | null = null;

  /** `meshes`: the trees of the file by name; `skin`: its material, with the atlas;
   * `sun`: the way to it, 1 long on the ground; `from`: the place on the piste that one sees a tree from.
   * `shade`: part of the height of each tree that has no sun (shade.ts), `dark`: how much of the sunlight that takes;
   * `layer`: that of the mountains, for the trees on the painted ground: they are pictures only, and their shadows are painted. */
  constructor(private readonly app: pc.AppBase, readonly trees: Tree[], quality: Quality, meshes: Map<string, pc.Mesh>, skin: pc.StandardMaterial,
    sun: SunWay, from: (z: number) => readonly [number, number], { shade, dark = 1, layer }: { shade?: Float32Array; dark?: number; layer?: pc.Layer } = {}) {
    const device = app.graphicsDevice, smooth = device.samples > 1;
    this.range = layer ? 0 : NEAR_RANGE[quality];
    this.look[2] = sun[0]; this.look[3] = sun[2];
    const make = (name: string, far: boolean) => {
      const m = skin.clone();
      m.name = name;
      m.diffuseVertexColor = true;
      m.opacityMap = m.diffuseMap; m.opacityMapChannel = "a";
      // With samples to share, fine twigs let the light through; without, all or nothing.
      m.alphaToCoverage = smooth; m.alphaTest = smooth ? .16 : .42;
      m.opacityShadowDither = pc.DITHER_BAYER8;
      m.cull = pc.CULLFACE_BACK; m.twoSidedLighting = false;
      // Needles and snow scatter the light: nothing shines.
      m.useMetalness = false; m.specular = pc.Color.BLACK; m.metalnessMap = null; m.glossMap = null;
      shadeForest(m, device, far, ATLAS_SIZE, CROWN_LIGHT);
      m.update();
      this.materials.push(m);
      return m;
    };
    this.far = make("Distant conifers", true);
    this.far.setParameter("forest_rise", sun[1]);
    this.far.setParameter("forest_dark", dark);
    this.far.setParameter("forest_glow", this.glow);
    this.looks = new Uint8Array(trees.length);
    this.tints = new Float32Array(trees.length * 3);
    this.turns = new Float32Array(trees.length);
    const format = pc.VertexFormat.getDefaultInstancingFormat(device), batches = new Map<number, number[]>(), pictures = new Uint8Array(trees.length);
    trees.forEach((tree, i) => {
      const { look, picture } = lookOf(tree.kind, tree.seed), other = (tree.seed * 7919) % 1, tone = LIGHT * (.84 + .28 * other), warm = ((tree.seed * 104729) % 1 - .5) * .09;
      this.looks[i] = look; pictures[i] = picture;
      this.tints.set([tone * (1 + warm), tone, tone * (1 - warm)], i * 3);
      // The side that its picture shows is the one a racer comes to.
      const [x, z] = from(tree.z - 55);
      this.turns[i] = Math.atan2(x - tree.x, z - tree.z) - Math.atan2(Math.cos(LOOKS[look].pictures[picture].turn), -Math.sin(LOOKS[look].pictures[picture].turn));
      const key = layer ? Math.floor(tree.z / SQUARE) * 1000 + Math.floor(tree.x / SQUARE) : Math.floor(tree.z / BATCH), list = batches.get(key);
      if (list) list.push(i); else batches.set(key, [i]);
    });
    this.root.addComponent("render", layer ? { castShadows: false, receiveShadows: false, layers: [layer.id] } : { castShadows: quality !== "low", receiveShadows: true });
    const instances: pc.MeshInstance[] = [], boxes: pc.BoundingBox[] = [], card = this.card(device);
    for (const list of batches.values()) {
      // Down the course, those in front hide the others: drawn first.
      list.sort((a, b) => trees[a].z - trees[b].z);
      const data = new Float32Array(list.length * FLOATS), box = new pc.BoundingBox(), low = new pc.Vec3(Infinity, Infinity, Infinity), high = new pc.Vec3(-Infinity, -Infinity, -Infinity);
      list.forEach((i, n) => {
        const tree = trees[i], look = LOOKS[this.looks[i]], p = look.pictures[pictures[i]], size = tree.height / look.height, wide = look.width * size / 2;
        data.set([tree.x, tree.y, tree.z, size, p.x / ATLAS_SIZE, p.y / ATLAS_SIZE, look.w / ATLAS_SIZE, look.h / ATLAS_SIZE,
          look.width, look.foot, look.top, look.radius * size * .55, ...this.tints.subarray(i * 3, i * 3 + 3), shade?.[i] ?? 0], n * FLOATS);
        low.min(new pc.Vec3(tree.x - wide, tree.y - 1, tree.z - wide)); high.max(new pc.Vec3(tree.x + wide, tree.y + tree.height + 1, tree.z + wide));
      });
      const buffer = new pc.VertexBuffer(device, format, list.length, { usage: pc.BUFFER_STATIC, data: data.buffer });
      this.buffers.push(buffer);
      const instance = new pc.MeshInstance(card, this.far, this.root);
      box.setMinMax(low, high);
      instance.setInstancing(buffer, true);
      instances.push(instance);
      boxes.push(box);
    }
    if (this.range) {
      const branches = make("Conifers branch by branch", false), many = new Array(LOOKS.length).fill(0);
      branches.setParameter("forest_glow", this.glow);
      this.looks.forEach(k => { many[k]++; });
      LOOKS.forEach((look, k) => {
        const mesh = meshes.get(look.name);
        if (!mesh || !many[k]) return;
        // No more trees than this stand that close: every one that lost its picture gets its branches.
        const room = Math.min(many[k], Math.ceil(Math.PI * (this.range + 10) ** 2 / 36)), data = new Float32Array(room * FLOATS);
        const buffer = new pc.VertexBuffer(device, format, room, { usage: pc.BUFFER_DYNAMIC, data: data.buffer });
        const instance = new pc.MeshInstance(mesh, branches, this.root);
        instance.setInstancing(buffer);
        instance.visible = false;
        this.buffers.push(buffer);
        instances.push(instance);
        this.near[k] = { instance, data, buffer, trees: [], drawn: 0 };
      });
    }
    this.root.render!.meshInstances = instances;
    // The component takes the bounds of its parts for its own: they are set after it has them.
    boxes.forEach((box, k) => instances[k].setCustomAabb(box));
    app.root.addChild(this.root);
    this.tell();
  }

  /** The quad that a distant tree's picture is on: one metre each way, its foot at the origin. */
  private card(device: pc.GraphicsDevice) {
    const mesh = new pc.Mesh(device);
    mesh.setPositions([-.5, 0, 0, .5, 0, 0, -.5, 1, 0, .5, 1, 0]);
    mesh.setNormals([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    mesh.setVertexStream(pc.SEMANTIC_TANGENT, [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4);
    mesh.setUvs(0, [0, 1, 1, 1, 0, 0, 1, 0]);
    mesh.setColors32(new Uint8ClampedArray(16).fill(255));
    mesh.setIndices([0, 1, 2, 2, 1, 3]);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    this.meshes.push(mesh);
    mesh.incRefCount();
    return mesh;
  }

  private tell() {
    this.far.setParameter("forest_eye", this.eye);
    this.far.setParameter("forest_look", this.look);
  }

  /** Is a tree drawn branch by branch? The same test as in the shader of the distant ones. */
  private close(i: number) {
    const { x, z } = this.trees[i], dx = Math.fround(x) - this.eye[0], dz = Math.fround(z) - this.eye[1], l = Math.hypot(dx, dz);
    return l < this.eye[2] && dx * this.look[0] + dz * this.look[1] > this.eye[3] * l - 9;
  }

  private choose() {
    for (const kind of this.near) if (kind) kind.trees.length = 0;
    this.trees.forEach((_, i) => { if (this.close(i)) this.near[this.looks[i]]?.trees.push(i); });
  }
  /** A long lens sees far, and there are more trees there than there is room for: up to the first of them that finds none. */
  private fit(camera: pc.Vec3) {
    const away = (i: number) => Math.hypot(this.trees[i].x - camera.x, this.trees[i].z - camera.z), all: number[] = [];
    let reach = this.eye[2];
    for (const kind of this.near) if (kind) {
      const room = kind.data.length / FLOATS, far = kind.trees.map(away).sort((a, b) => a - b);
      if (far.length > room) reach = Math.min(reach, far[room]);
      all.push(...far);
    }
    if (all.length > MOST) reach = Math.min(reach, all.sort((a, b) => a - b)[MOST]);
    if (reach < this.eye[2]) { this.eye[2] = reach - .01; this.choose(); }
  }

  /** The trees around the camera get their branches. `spread`: half of what it sees, across (radians). `zoom`: how
   * many times nearer its lens brings them. */
  update(camera: pc.Vec3, ahead: pc.Vec3, spread = .8, zoom = 1) {
    if (!this.range) return;
    const l = Math.hypot(ahead.x, ahead.z) || 1, x = ahead.x / l, z = ahead.z / l;
    if (Math.hypot(camera.x - this.eye[0], camera.z - this.eye[1]) < MOVED && x * this.look[0] + z * this.look[1] > TURNED && zoom < this.zoom * ZOOMED && zoom > this.zoom / ZOOMED) return;
    this.zoom = zoom;
    this.eye.set([camera.x, camera.z, this.range * zoom, Math.cos(Math.min(1.45, spread + .12))]);
    this.look[0] = x; this.look[1] = z;
    this.choose();
    if (zoom > 1) this.fit(camera);
    this.tell();
    const box = new pc.BoundingBox(new pc.Vec3(camera.x, camera.y, camera.z), new pc.Vec3(this.eye[2] + 8, 60, this.eye[2] + 8));
    for (const kind of this.near) {
      if (!kind) continue;
      const far = (i: number) => (this.trees[i].x - camera.x) ** 2 + (this.trees[i].z - camera.z) ** 2, room = kind.data.length / FLOATS;
      kind.trees.sort((a, b) => far(a) - far(b));
      kind.drawn = Math.min(room, kind.trees.length);
      for (let n = 0; n < kind.drawn; n++) {
        const i = kind.trees[n], tree = this.trees[i], size = tree.height / LOOKS[this.looks[i]].height, c = Math.cos(this.turns[i]) * size, s = Math.sin(this.turns[i]) * size;
        kind.data.set([c, 0, -s, this.tints[i * 3], 0, size, 0, this.tints[i * 3 + 1], s, 0, c, this.tints[i * 3 + 2], tree.x, tree.y, tree.z, 1], n * FLOATS);
      }
      kind.instance.visible = kind.drawn > 0;
      kind.instance.instancingCount = kind.drawn;
      kind.instance.setCustomAabb(box);
      if (kind.drawn) kind.buffer.setData(kind.data.buffer as ArrayBuffer);
    }
  }

  /** Keeps the trees around `camera` drawn branch by branch, from now on, in the light of `sun`. */
  follow(camera: pc.Entity, sun?: pc.Entity) {
    this.stop?.();
    const each = () => {
      const lens = camera.camera!, light = sun?.light;
      if (light) {
        const c = this.daylight.linear(light.color), much = light.enabled ? light.intensity * GLOW : 0;
        this.glow[0] = c.r * much; this.glow[1] = c.g * much; this.glow[2] = c.b * much;
        for (const m of this.materials) m.setParameter("forest_glow", this.glow);
      }
      this.update(camera.getPosition(), camera.forward, Math.atan(Math.tan(lens.fov * Math.PI / 360) * lens.aspectRatio), magnified(lens));
    };
    this.app.on("prerender", each);
    this.stop = () => { this.app.off("prerender", each); };
  }

  /** Trees drawn branch by branch now, and triangles in them. */
  get detail() {
    let trees = 0, triangles = 0;
    for (const kind of this.near) if (kind) { trees += kind.drawn; triangles += kind.drawn * kind.instance.mesh!.primitive[0].count / 3; }
    return { trees, triangles };
  }

  destroy() {
    this.stop?.();
    this.root.destroy();
    this.buffers.forEach(b => b.destroy());
    this.meshes.forEach(m => m.destroy());
    this.materials.forEach(m => m.destroy());
  }
}

/** The trees of the file by name, and their material. */
export function forestFile(asset: pc.Asset | null) {
  const file = (asset?.resource as pc.ContainerResource | undefined)?.instantiateRenderEntity();
  if (!file) return null;
  const meshes = new Map<string, pc.Mesh>();
  let skin: pc.StandardMaterial | null = null;
  for (const part of file.findComponents("render") as pc.RenderComponent[]) {
    meshes.set(part.entity.name, part.meshInstances[0].mesh!);
    skin = part.meshInstances[0].material as pc.StandardMaterial;
  }
  file.destroy();
  return skin && { meshes, skin };
}
