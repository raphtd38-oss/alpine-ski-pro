import * as pc from "playcanvas";
import type { PhysicsDiscipline } from "../../game/discipline-physics";
import { terrainHeight } from "../../game/course";
import type { Course, Frame } from "../../game/types";
import { RAD } from "../../game/athlete/anatomy";
import type { RaceEquipment } from "../../game/athlete/ski";
import { RaceSki } from "../race-ski";
import type { RacerAudit } from "./audit";
import { Body, archivedStance, hasFallen, stageOf, type Stage } from "./body";
import { BONES, SHIN_LENGTH, THIGH_LENGTH, ankleOf, bonesOf, shaftOf, type Figure } from "./figure";
import { distance, dot, quaternion, sub, unturned, type Place, type V3 } from "./space";
import { BeatingSkis } from "./flutter";
import { Striking } from "./striking";
import { edgesOf, partsOf } from "./touch";
import { bibTexture, setAccent, takeAccent } from "./wardrobe";

type Track = Course<PhysicsDiscipline>;
export const RACER_URL = "assets/racer/racer.glb";
/** Top of the boot above the ankle, in the frame of the cuff (m). */
const CUFF_TOP = .15;
/** Names the rest of the game gives to the joints. */
const JOINT_BONES = { Pelvis: "pelvis", Spine: "spine2", Chest: "chest", Neck: "neck", Head: "head" } as const;
const SIDE_BONES = { Hip: "thigh", Knee: "shin", Ankle: "cuff", Foot: "mount", Shoulder: "clavicle", UpperArm: "arm", Elbow: "fore", Wrist: "hand" } as const;

export interface Outfit {
  /** Number on the bib and place printed over it. */
  bib?: number; place?: string;
  /** Another team: white and blue instead of navy and orange. */
  other?: boolean;
  /** Translucent image of an earlier run. */
  ghost?: boolean;
}

/** The racer: the authored model (scripts/racer), dressed for a discipline,
 * whose bones follow the posture of body.ts. */
export class Racer {
  readonly root = new pc.Entity("Skier");
  readonly crown = new pc.Entity("Whole head");
  readonly rig: pc.Entity;
  readonly bones: Record<string, pc.Entity> = {};
  readonly joints: Record<string, pc.Entity> = {};
  readonly body: Body;
  /** The posture last drawn, and where. */
  figure?: Figure;
  private stage?: Stage;
  private frame?: Frame;
  private readonly skis: RaceSki[] = [];
  private readonly owned: { destroy(): void }[] = [];
  private readonly accents: pc.StandardMaterial[] = [];
  private cuffs = [0, 0];
  private readonly bent: [number, number][] = [[0, 0], [0, 0]];
  private readonly beating = new BeatingSkis();
  /** What of him strikes the gates, in the last two drawings. */
  readonly striking = new Striking();

  constructor(readonly app: pc.AppBase, asset: pc.Asset, readonly equipment: RaceEquipment, { bib = 27, place = "", other = false, ghost = false }: Outfit = {}) {
    const container = asset.resource as pc.ContainerResource & { materials: pc.Asset[] };
    this.rig = container.instantiateRenderEntity();
    this.body = new Body(equipment);
    this.root.addChild(this.rig); app.root.addChild(this.root);
    const find = (name: string) => {
      const node = this.rig.findByName(name) as pc.Entity | null;
      if (!node) throw new Error("The model of the racer has no " + name);
      return node;
    };
    const slalom = equipment.id === "SL";
    for (const [part, shown] of [["shaft-bent", !slalom], ["shaft-straight", slalom], ["slalom", slalom]] as const) find(part).enabled = shown;
    for (const name of BONES) this.bones[name] = find(name);
    this.bones.head.addChild(this.crown);
    for (const [alias, bone] of Object.entries(JOINT_BONES)) this.joints[alias] = this.bones[bone];
    for (const side of ["L", "R"]) for (const [alias, bone] of Object.entries(SIDE_BONES)) this.joints[side + alias] = this.bones[bone + side];

    // Materials of the outfit: one private copy of each, shared by its parts.
    const authored = (name: string) => {
      const material = container.materials.map(a => a.resource as pc.StandardMaterial).find(m => m.name === name);
      if (!material) throw new Error("The model of the racer has no material " + name);
      return material;
    };
    const kit = new Map<string, pc.StandardMaterial>(), wear = (name: string) => {
      const from = other && ["suit", "gear", "ski"].includes(name) ? name + " other" : name;
      let material = kit.get(from);
      if (!material) {
        material = authored(from).clone();
        kit.set(from, material); this.owned.push(material);
        if (name === "bib") { const print = bibTexture(app, bib, place); this.owned.push(print); material.diffuseMap = print; material.diffuse.set(1, 1, 1); }
        if (ghost) { material.diffuse.set(.25, .78, .85); material.blendType = pc.BLEND_NORMAL; material.opacity = .43; material.depthWrite = false; }
        else if (from === name && ["suit", "gear", "ski"].includes(name)) { takeAccent(material, app.graphicsDevice); this.accents.push(material); }
        material.update();
      }
      return material;
    };
    for (const render of this.rig.findComponents("render") as pc.RenderComponent[]) {
      render.castShadows = !ghost;
      for (const part of render.meshInstances) part.material = wear(part.material!.name);
    }
    for (const side of ["R", "L"]) {
      const ski = new RaceSki(app, this.bones["ski" + side], wear("ski"), equipment);
      ski.entity.render!.castShadows = !ghost;
      this.skis.push(ski);
    }
    this.paint("#ff4a22");
  }
  /** Colour of the accents of the suit, the helmet and the skis. */
  paint(colour: string) { for (const m of this.accents) setAccent(m, colour); }

  /** `soft`: from 0 on a race piste to 1 in fresh snow. */
  update(f: Frame, c: Track, dt: number, soft = 0) {
    const stage = this.stage = stageOf(f, c), figure = this.figure = this.body.pose(f, c, dt, stage), sample = f.athlete ?? archivedStance(f, c);
    this.frame = f; this.cuffs = sample.legs.map(l => l.cuff); this.striking.record(figure, stage, this.equipment.id === "SL", dt);
    this.root.setPosition(stage.x, stage.y, stage.z); this.root.setEulerAngles(0, f.heading / RAD, 0);
    for (const [name, place] of Object.entries(bonesOf(figure))) this.put(this.bones[name], place);
    // Nothing bends the skis of a racer who is down.
    const ease = Math.exp(-dt / .08);
    this.beating.move(this.equipment, edgesOf(figure, stage, this.equipment), [f.normalForceLeft, f.normalForceRight], dt, soft);
    sample.legs.forEach((leg, i) => {
      this.bent[i] = hasFallen(f) ? [this.bent[i][0] * ease, this.bent[i][1] * ease] : [leg.bend, leg.twist];
      this.skis[i].deform(...this.bent[i], this.beating.flap(i));
    });
  }
  private put(node: pc.Entity, { at, turn }: Place) {
    node.setLocalPosition(at[0], at[1], at[2]);
    const [x, y, z, w] = quaternion(turn);
    node.setLocalRotation(x, y, z, w);
  }
  resetCompetitionPose() { this.body.reset(); }

  /** Skis, poles, boots and bindings worn. */
  get equipmentCounts() { return { skis: this.skis.length, poles: 2, boots: 2, bindings: 2 }; }
  skiClearances(c: Track) {
    return this.skis.map((ski, i) => ({ position: this.bones["ski" + "RL"[i]].getPosition(), clearance: ski.minimumClearance((x, z) => terrainHeight(x, z, c)) }));
  }
  /** Seen from his own helmet, he has no head. The bone `crown` keeps it, for his shadow. */
  hideHead(hidden: boolean) {
    const size = hidden ? 1e-4 : 1, { head } = this.bones;
    if (head.getLocalScale().x === size) return;
    head.setLocalScale(size, size, size); this.crown.setLocalScale(1 / size, 1 / size, 1 / size);
  }
  /** Meshes drawn of him and of what he wears; `ski`: that of a ski, 0 on the right, 1 on the left, -1: none. */
  parts() {
    return (this.rig.findComponents("render") as pc.RenderComponent[]).filter(r => r.entity.enabled)
      .flatMap(r => r.meshInstances.map(part => ({ part, ski: this.skis.findIndex(s => s.entity === r.entity) })));
  }
  /** Do the maps of the sun hold his shadow? All of it or none, or that of each ski. */
  throwShadow(all: boolean | readonly boolean[]) {
    for (const r of this.rig.findComponents("render") as pc.RenderComponent[]) {
      const i = this.skis.findIndex(s => s.entity === r.entity), throws = typeof all === "boolean" ? all : i >= 0 && all[i];
      if (r.castShadows !== throws) r.castShadows = throws;
    }
  }
  /** Has each ski come off and gone away from him? */
  farSkis() { const from = this.bones.pelvis.getPosition(); return [0, 1].map(i => (this.figure?.skis[i].open ?? 0) > 0 && this.bones["ski" + "RL"[i]].getPosition().distance(from) > 1.6); }
  /** The ends of him and of what he wears, in the world, without the skis that are `far`; his feet and the top of his head. */
  ends(far: readonly boolean[]) {
    const place = (bone: pc.Entity, x: number, y: number, z: number) => { const p = bone.getWorldTransform().transformPoint(new pc.Vec3(x, y, z)); return [p.x, p.y, p.z] as const; };
    const at = (bone: string, x = 0, y = 0, z = 0) => place(this.bones[bone], x, y, z), head = place(this.crown, 0, .2, .02), mounts = [at("mountR"), at("mountL")] as const, half = this.equipment.length / 2;
    const skis = [0, 1].flatMap(i => far[i] ? [] : [half, -half].map(z => at("ski" + "RL"[i], 0, 0, z))), shafts = this.poleShafts().flatMap(s => s.map(p => [p.x, p.y, p.z] as const));
    return { head, feet: [0, 1, 2].map(k => (mounts[0][k] + mounts[1][k]) / 2) as unknown as V3,
      points: [head, at("pelvis"), ...mounts, ...["handR", "handL", "foreR", "foreL", "shinR", "shinL"].map(b => at(b)), ...skis, ...shafts] };
  }
  /** Shape of each ski, right then left (race-ski.ts). */
  skiShapes() { return this.skis.map(s => s.shape()); }
  /** Lower edge of each ski under the boot, in the world. */
  getSkiContacts() {
    const [left, right] = ["R", "L"].map(side => {
      const matrix = this.bones["ski" + side].getWorldTransform(), edges = [-.032, .032].map(x => matrix.transformPoint(new pc.Vec3(x, 0, 0)));
      return edges[0].y < edges[1].y ? edges[0] : edges[1];
    });
    return { left, right };
  }
  /** Running edge of each ski as drawn, tail then tip, in the world: right then left. */
  skiEdges() { return this.figure && this.stage ? edgesOf(this.figure, this.stage, this.equipment) : []; }
  /** Parts of a fallen racer that may slide on the snow. */
  onSnow() { return this.figure && this.stage ? partsOf(this.figure, this.stage, this.equipment) : []; }
  /** Shaft of each pole as drawn, grip first, right then left, in the world. */
  poleShafts() {
    return [0, 1].map(i => {
      const matrix = this.bones["pole" + "RL"[i]].getWorldTransform(), still = { grip: [0, 0, 0] as V3, pole: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const };
      return shaftOf(this.equipment.id === "SL", i, still).map(([x, y, z]) => matrix.transformPoint(new pc.Vec3(x, y, z)));
    });
  }
  /** Drawn pole tips, right then left, in world coordinates. */
  poleTips() { return this.poleShafts().map(shaft => { const p = shaft.at(-1)!; return [p.x, p.y, p.z]; }); }
  /** Measures the posture last drawn, and that the bones do follow it. */
  audit(audit: RacerAudit, _c: Track, z: number) {
    if (!this.figure || !this.stage) return;
    audit.sample(this.figure, this.equipment, this.stage.ground, z, this.frame?.athlete?.legs.map(l => !!l.tip), this.drawingError());
  }
  /** Largest distance (m) between a bone drawn and its place in the figure. */
  drawingError() {
    const inverse = this.root.getWorldTransform().clone().invert();
    return Math.max(...Object.entries(bonesOf(this.figure!)).map(([name, { at }]) => { const p = inverse.transformPoint(this.bones[name].getPosition()); return Math.hypot(p.x - at[0], p.y - at[1], p.z - at[2]); }));
  }
  /** Joints in the frame of the racer, with their height over the snow. */
  dump(_c?: Track) {
    const out: Record<string, number[]> = {}, figure = this.figure, stage = this.stage;
    if (!figure || !stage) return out;
    for (const [name, { at }] of Object.entries(bonesOf(figure))) out[name] = [...at, at[1] - stage.ground(at[0], at[2])].map(v => +v.toFixed(3));
    return out;
  }
  getCompetitionDiagnostics() {
    const f = this.figure;
    if (!f) return undefined;
    const at = (name: string): V3 => { const p = this.bones[name].getLocalPosition(); return [p.x, p.y, p.z]; }, order = [1, 0];
    const ankle = (i: number) => distance(at("cuff" + "RL"[i]), ankleOf(f.mounts[i])), thigh = (i: number) => distance(at("thigh" + "RL"[i]), at("shin" + "RL"[i])), shin = (i: number) => distance(at("shin" + "RL"[i]), at("cuff" + "RL"[i]));
    return { tuck: this.body.tuck,
      poleGripError: [0, 1].map(i => distance(at("pole" + "RL"[i]), f.arms[i].grip)),
      leftKneeFlexionDeg: f.legs[1].flex / RAD, rightKneeFlexionDeg: f.legs[0].flex / RAD,
      cuffFlexDeg: order.map(i => this.cuffs[i] / RAD),
      segmentErrorM: Math.max(...[0, 1].flatMap(i => [Math.abs(thigh(i) - THIGH_LENGTH), Math.abs(shin(i) - SHIN_LENGTH)])),
      leftAnkleTargetErrorM: ankle(1), rightAnkleTargetErrorM: ankle(0),
      // The shin in its boot: off the pivot of the cuff, and off the middle of
      // its top, across. Along the boot the drawn cuff follows the shin.
      shinInCuff: order.map(i => { const l = f.legs[i], d = unturned(f.mounts[i].turn, sub(l.knee, l.ankle)); return { pivotM: ankle(i), acrossM: CUFF_TOP * d[0] / Math.hypot(...d), alongM: 0 }; }),
      femurM: THIGH_LENGTH, tibiaM: SHIN_LENGTH, inclineDeg: Math.acos(Math.min(1, dot(f.chest.turn[1], [0, 1, 0]))) / RAD };
  }
  destroy() {
    for (const ski of this.skis) ski.destroy();
    this.root.destroy();
    for (const thing of this.owned) thing.destroy();
  }
}
/** Place printed on the bibs of a course: "Cortina d'Ampezzo — ..." → Cortina. */
export const bibPlace = (c: { name: string }) => c.name.split(" — ")[0].split(" ")[0];
export { archivedStance };
