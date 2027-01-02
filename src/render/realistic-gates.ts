import * as pc from "playcanvas";
import { terrainHeight } from "../game/course";
import type { Course, Gate, Quality } from "../game/types";
import { pairsOf, type Hit, type PolePair, type Strikers } from "./gates/pair";
import { PANEL_BOTTOM, PANEL_TOP, type Panel } from "./gates/panel";
import { JOINT, POLE_LENGTH, POLE_RADIUS, type HingedPole } from "./gates/pole";
import type { Shaft } from "./pole-shade";

/* The gates as they are drawn: poles on their joints and the panels between
 * them, wherever the racer who goes through sends them (docs/PIQUETS.md). The
 * judge (race.ts) and the shocks on the racer (game/poles.ts) are elsewhere. */

/** The poles and the cloth of farther gates stand still, and from the second
 * distance on the wind moves the cloth ten times a second (m from the racer). */
const LIVING_RANGE = 190, NEAR_RANGE = 55, FAR_REST = .1;
/** Beyond this the joint of a pole covers less than one pixel at 1080p. */
const SMALL_PART_RANGE = 110;
const GATE_DRAW_RANGE: Record<Quality, number> = { low: 240, medium: 350, high: 500, ultra: 650 };
/** Joint of the pole and hem of the panel round it: radii (m). A joint is at
 * most 35 mm across (FIS Specifications for Flex Poles, 4.3.4). */
const JOINT_RADIUS = .0175, HEM_RADIUS = .0195;

/** Ring of a tube: metres from the snow along the pole, radius (m), and how far
 * its surface faces the tip (rad). */
type Ring = readonly [at: number, radius: number, facing?: number];
const steps = (from: number, to: number, n: number, radius: number): Ring[] => Array.from({ length: n + 1 }, (_, k) => [from + (to - from) * k / n, radius] as const);
const CAP = POLE_LENGTH - POLE_RADIUS;
const SHAFT: readonly Ring[] = [...steps(0, JOINT, 6, POLE_RADIUS), ...steps(JOINT, CAP, 9, POLE_RADIUS).slice(1), [CAP + POLE_RADIUS * .707, POLE_RADIUS * .707, Math.PI / 4], [POLE_LENGTH, 0, Math.PI / 2]];
const SLEEVE: readonly Ring[] = [...steps(-.02, JOINT, 6, JOINT_RADIUS), [JOINT + .006, POLE_RADIUS, .8]];
const HEM = steps(PANEL_BOTTOM - .005, PANEL_TOP + .005, 4, HEM_RADIUS);
/** Points of a pole between which its shadow is straight (m along it): upright, and when it bends. */
const UPRIGHT = [0, POLE_LENGTH], BENT = [0, JOINT, (JOINT + POLE_LENGTH) / 2, POLE_LENGTH];

/** Skin of a tube that follows a pole, written into the arrays of a mesh. */
class Tube {
  readonly count: number;
  constructor(private readonly pole: HingedPole, private readonly rings: readonly Ring[], private readonly sides: number, private readonly from: number) { this.count = rings.length * (sides + 1); }
  weave(indices: number[]) {
    for (let r = 0; r < this.rings.length - 1; r++) for (let s = 0; s < this.sides; s++) { const a = this.from + r * (this.sides + 1) + s, b = a + this.sides + 1; indices.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  draw(positions: Float32Array, normals: Float32Array, shown = true) {
    let i = this.from * 3;
    for (const [at, radius, facing = 0] of this.rings) {
      const p = this.pole.at(at, place), [x, y, z] = this.pole.along(at, way), k = 1 / (1 + y), cos = Math.cos(facing), sin = Math.sin(facing);
      // Two directions across the pole that turn as little as it does.
      for (let s = 0; s <= this.sides; s++, i += 3) {
        const c = Math.cos(2 * Math.PI * s / this.sides), n = Math.sin(2 * Math.PI * s / this.sides), r = shown ? radius : 0;
        const ax = c * (1 - x * x * k) - n * x * z * k, ay = -c * x - n * z, az = -c * x * z * k + n * (1 - z * z * k);
        positions[i] = p[0] + r * ax; positions[i + 1] = p[1] + r * ay; positions[i + 2] = p[2] + r * az;
        normals[i] = ax * cos + x * sin; normals[i + 1] = ay * cos + y * sin; normals[i + 2] = az * cos + z * sin;
      }
    }
  }
}
const place = [0, 0, 0], way = [0, 0, 0];

/** One mesh that is written anew when what it shows has moved. */
class Skin {
  readonly entity: pc.Entity;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  private readonly mesh: pc.Mesh;
  constructor(device: pc.GraphicsDevice, parent: pc.Entity, name: string, material: pc.Material, uv: number[], indices: number[], castShadows: boolean) {
    this.positions = new Float32Array(uv.length / 2 * 3); this.normals = new Float32Array(this.positions.length);
    this.mesh = new pc.Mesh(device);
    this.mesh.clear(true, false);
    this.mesh.setIndices(indices); this.mesh.setUvs(0, uv);
    this.mesh.setPositions(this.positions); this.mesh.setNormals(this.normals); this.mesh.update();
    this.entity = new pc.Entity(name);
    this.entity.addComponent("render", { meshInstances: [new pc.MeshInstance(this.mesh, material)] });
    this.entity.render!.castShadows = castShadows;
    parent.addChild(this.entity);
  }
  show() { this.mesh.setPositions(this.positions); this.mesh.setNormals(this.normals); this.mesh.update(); }
  destroy() { this.mesh.destroy(); }
}
/** The same tube on every pole of a pair, as one mesh. */
function tubes(device: pc.GraphicsDevice, parent: pc.Entity, name: string, material: pc.Material, poles: readonly HingedPole[], rings: readonly Ring[], sides: number, castShadows: boolean) {
  const uv: number[] = [], indices: number[] = [], each = poles.map((p, k) => new Tube(p, rings, sides, k * rings.length * (sides + 1)));
  for (const t of each) { t.weave(indices); for (const [at] of rings) for (let s = 0; s <= sides; s++) uv.push(s / sides, Math.max(0, at / POLE_LENGTH)); }
  const skin = new Skin(device, parent, name, material, uv, indices, castShadows);
  return { skin, draw: () => { for (const t of each) t.draw(skin.positions, skin.normals); skin.show(); } };
}
/** The cloth of a panel and its hems round the poles, as one mesh. It is printed on both sides: the racer reads it from
 * above and the cameras from below. */
function cloth(device: pc.GraphicsDevice, parent: pc.Entity, material: pc.Material, panel: Panel, poles: readonly HingedPole[], side: number, castShadows: boolean) {
  const { cols, rows, stride } = panel, uv: number[] = [], indices: number[] = [], sides = 6, flat = stride * (rows + 1);
  // The columns run from the turning pole outwards. The racer reads the panel
  // from left to right, which is inwards on the pair to his left.
  const across = (u: number) => side > 0 ? 1 - u : u;
  // The rows run up from the lower edge, and the columns to the left of the racer or to his right: what faces him changes with them.
  for (const back of [0, 1]) for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u = across(c / cols);
    uv.push(back ? 1 - u : u, 1 - r / rows);
    if (r < rows && c < cols) { const a = back * flat + r * stride + c, b = a + stride; indices.push(...(back > 0) === (side > 0) ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1]); }
  }
  const hems = poles.map((p, k) => new Tube(p, HEM, sides, 2 * flat + k * HEM.length * (sides + 1)));
  hems.forEach((h, k) => { h.weave(indices); HEM.forEach((_, r) => { for (let s = 0; s <= sides; s++) uv.push(across(k), 1 - r / (HEM.length - 1)); }); });
  const skin = new Skin(device, parent, "Gate textile flag", material, uv, indices, castShadows), behind = 3 * flat;
  return { skin, draw: () => {
    skin.positions.set(panel.place); skin.positions.set(panel.place, behind);
    for (let i = 0; i < behind; i++) { const n = -panel.normals[i] * Math.sign(side); skin.normals[i] = n; skin.normals[behind + i] = -n; }
    hems.forEach((h, k) => h.draw(skin.positions, skin.normals, k > 0 || !panel.open)); skin.show();
  } };
}

/** What stands on one side of the gate. */
class DrawnPair {
  readonly pair: PolePair;
  readonly side: number;
  private readonly shafts; private readonly joints; private readonly panel;
  private readonly hinge = new pc.Entity("Pole hinge");
  private moving = true;
  private seen?: Shaft[];
  constructor(device: pc.GraphicsDevice, parent: pc.Entity, { side, x, y, pair }: ReturnType<typeof pairsOf>[number], poleMaterial: pc.Material, clothMaterial: pc.Material, jointMaterial: pc.Material, low: boolean, gateHeight: number) {
    this.pair = pair; this.side = side;
    const { hinge } = this, { poles } = pair;
    hinge.setLocalPosition(x, y - gateHeight, 0); parent.addChild(hinge);
    this.shafts = tubes(device, hinge, "Flexible slalom pole", poleMaterial, poles, SHAFT, low ? 7 : 10, false);
    this.shafts.skin.entity.tags.add("pole");
    this.joints = tubes(device, hinge, "Flexible pole joint", jointMaterial, poles, SLEEVE, low ? 6 : 8, false);
    if (pair.panel) this.panel = cloth(device, hinge, clothMaterial, pair.panel, poles, side, !low);
    this.draw();
  }
  private draw() { this.drawPoles(); this.panel?.draw(); }
  private drawPoles() { this.shafts.draw(); this.joints.draw(); this.seen = undefined; }
  /** Its poles in the world, for their shadow (pole-shade.ts). */
  get standing(): readonly Shaft[] {
    const world = this.hinge.getWorldTransform(), point = new pc.Vec3();
    return this.seen ??= this.pair.poles.map(pole => ({ radius: POLE_RADIUS, points: (pole.still ? UPRIGHT : BENT).map(a => { const [x, y, z] = pole.at(a); world.transformPoint(point.set(x, y, z), point); return [point.x, point.y, point.z] as const; }) }));
  }
  reset() { this.pair.reset(); this.moving = false; this.draw(); }
  set small(shown: boolean) { this.joints.skin.entity.enabled = shown; }
  advance(dt: number, body: Strikers | undefined, rounds: number, rest: number) {
    if (!(dt > 0)) return;
    this.pair.rest = rest;
    this.pair.advance(dt, body, rounds);
    // One picture more once they stand still, to show them upright.
    const moved = !this.pair.still;
    if (moved || this.moving) this.drawPoles();
    if (this.pair.blown) this.panel?.draw();
    this.moving = moved;
  }
  destroy() { this.shafts.skin.destroy(); this.joints.skin.destroy(); this.panel?.skin.destroy(); }
}

/** A pole struck by the racer, or one that came back upright. */
export interface GateHit extends Hit { side: number }

/** A gate as it is drawn: one pair for each pole of its opening, or one pole
 * alone in single-pole slalom (ICR 804). */
export class RealisticSuperGGate {
  readonly entity: pc.Entity;
  private readonly pairs: DrawnPair[];
  private readonly gateZ: number;
  private small = true;
  private readonly drawRange: number;
  private readonly rounds: number;

  constructor(device: pc.GraphicsDevice, parent: pc.Entity, course: Course, gate: Gate, poleMaterial: pc.StandardMaterial, clothMaterial: pc.StandardMaterial, jointMaterial: pc.StandardMaterial, quality: Quality) {
    this.gateZ = gate.z;
    this.drawRange = GATE_DRAW_RANGE[quality];
    this.rounds = quality === "high" || quality === "ultra" ? 4 : 3;
    const height = terrainHeight(gate.x, gate.z, course);
    this.entity = new pc.Entity(`Gate ${gate.id + 1}`);
    this.entity.setLocalPosition(gate.x, height, gate.z);
    this.entity.setLocalEulerAngles(0, (gate.heading ?? 0) * 180 / Math.PI, 0);
    parent.addChild(this.entity);
    const low = quality === "low";
    this.pairs = pairsOf(course, gate, low ? [10, 5] : [14, 8]).map(p => new DrawnPair(device, this.entity, p, poleMaterial, clothMaterial, jointMaterial, low, height));
  }
  /** Poles that only hold the far edge of a panel. */
  get outerPoles() { return this.pairs.filter(p => p.pair.outer).length; }
  /** Its poles in the world, if they are drawn. */
  get shafts() { return this.entity.enabled ? this.pairs.flatMap(p => p.standing) : []; }
  /** The poles and the cloth, for the checks. */
  get standing() { return this.pairs.map(p => p.pair); }

  /** As it is set before a run. */
  reset() { for (const p of this.pairs) p.reset(); }
  /** `dt` seconds later. `body`: the racer who is drawn. Says what he struck,
   * and which poles came back upright, how hard (0 to 1). */
  update(dt: number, body: Strikers | undefined, focusZ: number | undefined, struck: GateHit[], back: { side: number; strength: number }[]) {
    const distance = Number.isFinite(focusZ) ? Math.abs(this.gateZ - focusZ!) : 0;
    this.entity.enabled = distance <= this.drawRange + (this.entity.enabled ? 15 : -15);
    const small = distance <= SMALL_PART_RANGE + (this.small ? 8 : -8);
    if (small !== this.small) { this.small = small; for (const p of this.pairs) p.small = small; }
    if (!this.entity.enabled || distance > LIVING_RANGE) return;
    for (const p of this.pairs) {
      p.advance(dt, body, this.rounds, distance > NEAR_RANGE ? FAR_REST : 0);
      for (const hit of p.pair.hits) struck.push({ ...hit, side: p.side });
      if (p.pair.back) back.push({ side: p.side, strength: p.pair.back });
    }
  }
  destroy() { for (const p of this.pairs) p.destroy(); }
}
