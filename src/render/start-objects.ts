import * as pc from "playcanvas";
import type { RaceEquipment } from "../game/athlete/ski";
import { SHADE_ON_SNOW } from "./geometry";
import type { V3 } from "./mesh-batch";
import { SKI_CORNERS, SKI_FACES, SKI_UVS, skiSurface } from "./race-ski";
import { accentOf, takeAccent } from "./racer/wardrobe";

/**
 * Objects of the start house, of its gate and of its roof, modelled and painted
 * in scripts/start (docs/CABANE_DEPART.md): the furniture is one mesh with its
 * own sheets; the skis, bindings and helmet wear those of the racer.
 * Metres, in the start frame: x across, z down the piste, the floor at y = 0.
 */
export const HUT_URL = "assets/start/hut.glb";
/** The rack against the left wall, as scripts/start/hut.py builds it: places of
 * the pairs along z, foot of the skis, and how much they lean on it. */
export const RACK = { slots: [-.76, -.59, -.42, -.25, -.08, .09], x: -3.43, lean: .17, sill: .041 } as const;
/** Pairs in the rack: one place is empty, somebody is wearing them. */
const PAIRS = [[0, 0], [1, 1], [2, 2], [4, 1], [5, 0]] as const;
/** Colours of the teams: the accent of the racer's sheet, or its second livery. */
const LIVERIES = ["#c3202c", null, "#1f8f9c"] as const;

/** A piece of equipment put somewhere: where its own axes point, and its origin. */
export interface Stand { x: V3; y: V3; z: V3; at: V3 }
interface Shape { positions: ArrayLike<number>; normals: ArrayLike<number>; uvs: ArrayLike<number>; indices: ArrayLike<number> }
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const placed = (s: Stand, x: number, y: number, z: number): V3 => plus(plus(plus(s.at, s.x, x), s.y, y), s.z, z);
export function skiShape(e: RaceEquipment): Shape {
  const positions = new Float32Array(3 * SKI_CORNERS), normals = new Float32Array(3 * SKI_CORNERS);
  skiSurface(e, 0, 0, positions, normals);
  return { positions, normals, uvs: SKI_UVS, indices: SKI_FACES };
}
/** The skis of the rack, two by two, base to base, their tails on the sill. */
export function rackSkis(e: RaceEquipment): { livery: number; stand: Stand }[] {
  const { positions } = skiShape(e), up = unit([-RACK.lean, 1, 0]), out = unit([1, RACK.lean, 0]);
  // Bases touch where the camber is highest: near the tips and the tails.
  let camber = 0;
  for (let k = 1; k < positions.length; k += 3) camber = Math.min(camber, positions[k]);
  return PAIRS.flatMap(([slot, livery]) => [1, -1].map(side => {
    const y = plus([0, 0, 0], out, side), foot: V3 = [RACK.x - RACK.lean * RACK.sill, RACK.sill + .006, RACK.slots[slot]];
    return { livery, stand: { x: cross(y, up), y, z: up, at: plus(plus(foot, up, e.length / 2), y, .0008 - camber) } };
  }));
}
/** The helmet and its goggles wait on the bench between two bags, turned to the room. */
const HELMET: Stand = { x: [Math.sin(.42), 0, Math.cos(.42)], y: [0, 1, 0], z: [-Math.cos(.42), 0, Math.sin(.42)], at: [3.655, .479, 1.44] };

/** Pieces that share a material, in one mesh. */
class Pile {
  readonly p: number[] = []; readonly n: number[] = []; readonly uv: number[] = []; readonly i: number[] = [];
  add({ positions, normals, uvs, indices }: Shape, s: Stand) {
    const first = this.p.length / 3, turn: Stand = { ...s, at: [0, 0, 0] };
    for (let k = 0; k < positions.length; k += 3) {
      this.p.push(...placed(s, positions[k], positions[k + 1], positions[k + 2]));
      this.n.push(...placed(turn, normals[k], normals[k + 1], normals[k + 2]));
    }
    for (let k = 0; k < uvs.length; k++) this.uv.push(uvs[k]);
    for (let k = 0; k < indices.length; k++) this.i.push(first + indices[k]);
  }
}

export class StartObjects {
  /** Materials made here, to be destroyed with the scenery. */
  readonly materials: pc.StandardMaterial[] = [];
  private readonly parts: pc.Entity;
  private readonly file: pc.ContainerResource & { materials: pc.Asset[] };
  constructor(private readonly app: pc.AppBase, file: pc.Asset, private readonly racer: pc.Asset | null) {
    this.file = file.resource as typeof this.file;
    this.parts = this.file.instantiateRenderEntity();
  }
  /** A group of the file, its own axes set at `at` of its parent. */
  put(parent: pc.Entity, part: string, name: string, at: V3, castShadows: boolean) {
    const node = this.parts.findByName(part) as pc.Entity | null;
    if (!node) throw new Error("The file of the start house has no " + part);
    const holder = new pc.Entity(name);
    holder.setLocalPosition(...at);
    parent.addChild(holder); holder.addChild(node);
    node.render!.castShadows = castShadows;
    return holder;
  }
  /** Everything that stands in the house, on its floor. */
  furnish(parent: pc.Entity, floor: number, e: RaceEquipment, castShadows: boolean): pc.Entity {
    const all = this.put(parent, "set", "Start house furniture", [0, floor, 0], castShadows);
    const shade = this.put(all, "shade", "Start house shade on the snow", [0, .006, 0], false).findComponent("render") as pc.RenderComponent;
    shade.meshInstances[0].material = this.shade(); shade.meshInstances[0].drawBucket = SHADE_ON_SNOW; shade.receiveShadows = false;
    this.put(all, e.id === "SL" ? "slalom poles" : "poles", "Start house poles in the snow", [0, 0, 0], castShadows);
    if (this.racer) this.equip(all, e, castShadows);
    return all;
  }
  /** Skis with their bindings and a helmet, in the colours of three teams. */
  private equip(parent: pc.Entity, e: RaceEquipment, castShadows: boolean) {
    const ski = skiShape(e), binding = this.shape("binding"), skis = LIVERIES.map(() => new Pile()), gear = LIVERIES.map(() => new Pile()), visor = new Pile();
    for (const { livery, stand } of rackSkis(e)) { skis[livery].add(ski, stand); gear[livery].add(binding, stand); }
    gear[0].add(this.shape("helmet"), HELMET); visor.add(this.shape("visor"), HELMET);
    for (const [kind, piles] of [["ski", skis], ["gear", gear]] as const) {
      const accented = this.worn(kind).clone();
      takeAccent(accented, this.app.graphicsDevice); accented.update();
      this.materials.push(accented);
      piles.forEach((pile, k) => {
        const colour = LIVERIES[k], drawn = this.draw(parent, `Start house ${kind === "ski" ? "skis" : "bindings and helmet"} ${k + 1}`, pile, colour ? accented : this.worn(kind + " other"), castShadows && kind === "ski");
        if (colour) drawn.setParameter("material_accent", accentOf(colour));
      });
    }
    this.draw(parent, "Start house goggles", visor, this.worn("lens"), false);
  }
  private draw(parent: pc.Entity, name: string, { p, n, uv, i }: Pile, material: pc.Material, castShadows: boolean) {
    const mesh = new pc.Mesh(this.app.graphicsDevice), entity = new pc.Entity(name);
    mesh.setPositions(p); mesh.setNormals(n); mesh.setUvs(0, uv); mesh.setIndices(i); mesh.update();
    const drawn = new pc.MeshInstance(mesh, material);
    entity.addComponent("render", { meshInstances: [drawn], castShadows, receiveShadows: true });
    parent.addChild(entity);
    return drawn;
  }
  private shape(part: string): Shape {
    const mesh = (this.parts.findByName(part) as pc.Entity).render!.meshInstances[0].mesh!;
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    mesh.getPositions(positions); mesh.getNormals(normals); mesh.getUvs(0, uvs); mesh.getIndices(indices);
    return { positions, normals, uvs, indices };
  }
  /** A material of the racer's file. */
  private worn(name: string) {
    const found = (this.racer!.resource as typeof this.file).materials.map(a => a.resource as pc.StandardMaterial).find(m => m.name === name);
    if (!found) throw new Error("The model of the racer has no material " + name);
    return found;
  }
  /** What the objects take of the light of the roof, on the floor around them. */
  private shade() {
    const map = this.file.materials.map(a => a.resource as pc.StandardMaterial).find(m => m.name === "shade")!.aoMap, m = new pc.StandardMaterial();
    m.name = "Start house shade on the snow";
    m.useLighting = false; m.useSkybox = false; m.diffuse.set(0, 0, 0); m.specular.set(0, 0, 0); m.emissive.set(.035, .05, .085);
    m.opacityMap = map; m.opacityMapChannel = "r"; m.opacity = .9;
    m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.depthBias = -1; m.slopeDepthBias = -1; m.update();
    this.materials.push(m);
    return m;
  }
  /** What was not placed is not needed any more. */
  close() { this.parts.destroy(); }
}
