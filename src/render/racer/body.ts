import { gradient, terrainHeight } from "../../game/course";
import { safetyNet } from "../../game/finish-compound";
import type { PhysicsDiscipline } from "../../game/discipline-physics";
import { turningPole, turnSide } from "../../game/gate-geometry";
import { FIXED_DT } from "../../game/physics";
import { angleDiff, clamp, type Course, type Frame } from "../../game/types";
import { RAD, STANCE_HALF, type AthleteSample, type LimbSample } from "../../game/athlete/anatomy";
import { finishGesture, type ArmGesture } from "../../game/athlete/finish-gesture";
import { HIP_FORWARD, HIP_RISE, bootsIn, fromBoot, type Boot } from "../../game/athlete/posture";
import type { RaceEquipment } from "../../game/athlete/ski";
import { armsState, buildArms } from "./arms";
import { headOf, legCapsules, shoulderRoom, skiBuried, skiHeight, trunkOf, type Ground } from "./clear";
import type { Drawn } from "./fall";
import { buildTrunk, thighFlex, worn, type Figure } from "./figure";
import { HIP_FLEX, legState, settleLegs } from "./legs";
import { about, add, after, follow, mix, pitch, roll, sub, turned, unit, yaw, type Place, type V3 } from "./space";
import { Tape } from "./tape";

/* The racer of a frame (docs/SKIEUR.md): pelvis, legs and trunk from the
 * posture the forces give (game/athlete/posture.ts), then what a racer does
 * with his head, his arms and his poles. No virtual animation clip: a turn is
 * drawn from its forces, whichever they are, and a fall is simulated (fall.ts). */

type Track = Course<PhysicsDiscipline>;
/** Most of the turn of the shoulders over the pelvis (rad), a little inside
 * the 30 degrees of thoracolumbar rotation (38 CFR 4.71a, note 2). */
const TRUNK_TURN = 27 * RAD;
/** His back twists by no more than this between the pelvis and the chest
 * (rad): beyond it the hips turn over the thighs with the shoulders. */
const TWIST = 7 * RAD;
/** Room (m) the shoulders keep over the legs and what they like to have more,
 * the most the back rises for it (rad) and the natural frequency with which it
 * does (rad/s). */
const SHOULDER_ROOM = .03, SPARE_ROOM = .03, MOST_RISE = 25 * RAD, RISE_RATE = 20;
/** Rates (1/s) at which the head turns to what it looks at, and at which the
 * slope under the skis is felt by the arms and the head. */
const LOOK_RATE = 7, SLOPE_RATE = 9;
/** How far ahead a racer looks: seconds of travel, and bounds (m). */
const SIGHT = { time: 1.1, near: 9, far: 45 } as const;

/** Missing biomechanical samples are possible at the start and in old replays.
 * Reconstruct a static constrained stance for those frames only. */
export function archivedStance(f: Frame, c: Track): AthleteSample {
  const [gx, gz] = gradient(f.x, f.z, c);
  const rise = Math.atan(gx * Math.sin(f.heading) + gz * Math.cos(f.heading));
  const across = gx * Math.cos(f.heading) - gz * Math.sin(f.heading);
  const limb = (side: number): LimbSample => ({ heave: f.height + side * STANCE_HALF * across, pitch: rise, roll: Math.atan(-across * Math.cos(rise)) + (side < 0 ? f.edgeLeft ?? f.edge : f.edgeRight ?? f.edge), bend: .005, twist: 0,
    cuff: .04, shoulder: .57, elbow: 1.05, pronation: .40, pole: 1.0 });
  return { hip: .83 + f.height - .10 * f.tuck, bank: clamp(f.edge, -.65, .65), trunk: .44 + .62 * f.tuck,
    counter: -f.edge * .18, legs: [limb(-1), limb(1)] };
}
/** Is he down, or on his way there (game/crash.ts)? */
export const hasFallen = (f: Frame) => !!f.crashCause && (f.gateCrashElapsed ?? -1) >= 0;
/** A frame seen from the racer: the snow under him and back to the world. */
export interface Stage { x: number; y: number; z: number; heading: number; ground: Ground; toWorld: (p: V3) => V3; toBody: (p: V3) => V3 }
export function stageOf(f: Pick<Frame, "x" | "z" | "heading">, c: Track): Stage {
  const y = terrainHeight(f.x, f.z, c), cos = Math.cos(f.heading), sin = Math.sin(f.heading);
  const x = f.x, z = f.z;
  return { x, y, z, heading: f.heading,
    ground: (a, b) => terrainHeight(x + a * cos + b * sin, z - a * sin + b * cos, c) - y,
    toWorld: ([a, h, b]) => [x + a * cos + b * sin, y + h, z - a * sin + b * cos],
    toBody: ([a, h, b]) => { const dx = a - x, dz = b - z; return [dx * cos - dz * sin, h - y, dx * sin + dz * cos]; } };
}
export const bootsOf = (f: Frame, sample: AthleteSample) => sample.legs.map((leg, i) => ({ side: i === 0 ? -1 : 1, heave: leg.heave, pitch: leg.pitch,
  roll: leg.roll ?? (i === 0 ? f.edgeLeft : f.edgeRight) ?? f.edge, yaw: angleDiff((i === 0 ? f.skiYawLeft : f.skiYawRight) ?? f.heading, f.heading), lead: leg.ahead })) as [Boot, Boot];
export const mountOf = (b: Boot): Place => ({ at: add([b.side * STANCE_HALF, b.heave, 0], fromBoot(b, 0, 0, b.lead ?? 0)), turn: after(yaw(b.yaw), after(pitch(-b.pitch), roll(-b.roll))) });

/** How long before and after a pole his hands are busy with it (s). */
const BUSY = .7;
/** Height (m) of the top sheet of a ski over the snow, at the least. */
const SHOWS = .003;

export class Body {
  private legs = legState();
  private arms = armsState();
  private look = 0;
  private slope?: number;
  /** Height of the snow under him in the last picture (m). */
  private level = 0;
  private clock = 0;
  /** The last two postures drawn, the last one first. */
  private drawn: Drawn[] = [];
  private tape?: Tape;
  /** Share of the tuck drawn (0 to 1), and how much the back rose (rad). */
  tuck = 0; rise = 0;
  private rising = [0];
  constructor(readonly equipment: RaceEquipment) {}
  reset() { this.legs = legState(); this.arms = armsState(); this.look = 0; this.slope = undefined; this.rise = 0; this.rising = [0]; this.clock = 0; this.drawn = []; }

  /** The racer of frame `f`, `dt` seconds after the previous one. */
  pose(f: Frame, c: Track, dt: number, stage = stageOf(f, c)): Figure {
    if (hasFallen(f)) return this.fallen(f, c, dt, stage);
    // Back on his skis or somewhere else: a replay was sought back, or a new
    // run begins. He does not come out of the gestures he was in.
    if (this.fell || this.elsewhere(f, dt)) { this.fell = false; this.reset(); }
    // The clock of a paused game is stopped: he holds still. Another moment,
    // as of a replay sought while it is paused, is a step of the physics away
    // at the least: no gesture is made in no time.
    const moment = [f.t, f.x, f.z, f.height, f.heading, f.athlete?.hip, f.athlete?.trunk];
    if (dt <= 0 && this.drawn.length) {
      if (moment.every((v, k) => v === this.moment[k])) return this.drawn[0].figure;
      dt = FIXED_DT;
    }
    this.moment = moment;
    const figure = this.upright(f, c, dt, stage);
    this.drawn = [{ figure, stage }, ...this.drawn.slice(0, 1)];
    return figure;
  }
  private fell = false;
  /** What tells the moment of the posture drawn last. */
  private moment: (number | undefined)[] = [];
  /** Whether nobody can have come here from where he was drawn last. */
  private elsewhere(f: Frame, dt: number) {
    const last = this.drawn[0]?.stage;
    return !!last && Math.hypot(last.x - f.x, last.z - f.z) > 2 + 45 * dt;
  }
  /** The racer of a fall: simulated on from the posture drawn last, or as it
   * was simulated when the frame has been seen before. */
  private fallen(f: Frame, c: Track, dt: number, stage: Stage): Figure {
    if (!this.tape?.holds(f)) {
      let [last, before] = this.drawn;
      // No drawing just before: a fall opened in its middle starts there.
      if (!last || this.elsewhere(f, dt)) {
        this.reset(); last = { stage, figure: this.upright({ ...f, athlete: archivedStance(f, c) }, c, 0, stage) }; before = undefined!;
      }
      this.tape = new Tape(f, last, this.equipment, { height: (x, z) => terrainHeight(x, z, c), slope: (x, z) => gradient(x, z, c), net: (x, z) => safetyNet(x, z, c) }, before);
    }
    this.fell = true; this.tuck = this.rise = 0;
    return this.tape.figure(f, stage);
  }
  private upright(f: Frame, c: Track, dt: number, stage: Stage): Figure {
    const sample = f.athlete ?? archivedStance(f, c), pose = sample.pose, id = this.equipment.id, first = this.slope === undefined;
    const boots = pose ? bootsIn(pose, bootsOf(f, sample)) : bootsOf(f, sample), skis = boots.map((b, i): Place => {
      // The snow is not drawn giving way under a ski: on a bump taken hard, the
      // ski is raised until its top sheet shows, and the leg gives by as much.
      const m = mountOf(b), deep = skiBuried(m, sample.legs[i].bend, stage.ground, this.equipment) + SHOWS;
      return deep > 0 ? { ...m, at: [m.at[0], m.at[1] + deep, m.at[2]] } : m;
    }) as [Place, Place];
    // The drawn tuck comes from the posture, on nearly flat skis only.
    const tuck = this.tuck = pose?.compact ?? clamp((sample.trunk - .39) / .70, 0, 1);
    const lean = pose?.roll ?? sample.bank * .71, bend = pose?.bend ?? sample.counter, incline = pose?.incline ?? sample.bank;
    // The hips: middle of both joints for a pelvis at the place solved from
    // the forces.
    const hips = add([pose?.shift ?? .5 * Math.sin(sample.bank), pose?.hip ?? sample.hip - .01, pose?.fore ?? -.165 - .12 * tuck], turned(roll(-lean), [0, HIP_RISE, HIP_FORWARD]));
    const reacting = !!f.finishMood && (f.finishReaction ?? 0) > 0;
    this.clock = reacting ? this.clock + dt : 0;
    const gesture = reacting ? finishGesture(f.finishMood!, f.finishReaction!, f.finishLookYaw ?? 0, this.clock) : undefined, by = gesture?.share ?? 0;
    const lifted = skis.map(m => skiHeight(m, stage.ground, this.equipment) - .02) as [number, number];
    const axial = clamp((sample.axial ?? 0) + by * .22 * (gesture?.look ?? 0), -TRUNK_TURN, TRUNK_TURN), turn = axial - TWIST * Math.tanh(axial / TWIST);
    const settled = settleLegs(this.legs, hips, lean, skis, lifted, stage.ground, this.equipment, dt, turn), mounts = settled.mounts;

    const down = -.5 * (boots[0].pitch + boots[1].pitch), slope = this.slope = first ? down : this.slope! + (down - this.slope!) * (1 - Math.exp(-dt * SLOPE_RATE));
    const flex = (pose?.flex ?? sample.trunk) + by * (gesture?.flex ?? 0), eye: V3 = add(settled.hips, [0, .62 * Math.cos(flex) + .1, .62 * Math.sin(flex)]);
    const gates = this.gatesNow(f, c, stage), sight = sample.gaze ? { look: sample.gaze[0], down: sample.gaze[1] } : this.sight(f, c, stage, eye);
    this.look += (sight.look - this.look) * (first ? 1 : 1 - Math.exp(-dt * LOOK_RATE));
    const trunkAt = (flex: number) => buildTrunk({
      hips: settled.hips, roll: settled.roll, bend: lean + bend - settled.roll, axial, turn: settled.turn, flex, round: pose?.round, tilt: HIP_FLEX - Math.max(...settled.legs.map(l => thighFlex(l, settled.roll, settled.turn))),
      gaze: sight.down * (1 - by) + by * (gesture?.nod ?? 0), look: this.look * (1 - by) + by * (gesture?.look ?? 0),
      // The eyes stay closer to level than the shoulders.
      level: .35 * (lean + bend),
    });
    // The arms need room between the shoulders and the knees: the back rises
    // over them in the deepest crouch, as fast as a back does or as it must.
    const legs = legCapsules(settled.legs), kept = (rise: number, room: number) => {
      for (let n = 0; n < 10 && rise < MOST_RISE; n++) {
        const trunk = trunkAt(flex - rise), lack = room - Math.min(...legs.map(l => shoulderRoom(trunk, l)));
        if (lack < .0005) break;
        rise = Math.min(MOST_RISE, rise + lack / .5);
      }
      return rise;
    };
    const wanted = kept(0, SHOULDER_ROOM + SPARE_ROOM), rise = [first ? wanted : this.rise];
    if (!first) follow(rise, this.rising, [wanted], RISE_RATE, dt);
    const least = kept(Math.max(0, rise[0]), SHOULDER_ROOM);
    if (least > rise[0] && dt > 0 && !first) this.rising[0] = (least - this.rise) / dt;
    this.rise = least;
    const trunk = trunkAt(flex - least);
    const body = [...trunkOf(trunk), headOf(trunk), ...legs];
    const swung = sample.legs.map(l => ({ shoulder: l.shoulder, elbow: l.elbow, out: .34, fore: .22, pole: l.pole })) as [ArmGesture, ArmGesture];
    const arms = buildArms(this.arms, { trunk, body, mounts, ground: stage.ground, climb: first ? 0 : stage.y - this.level, tuck, incline, lean: lean + bend, axial, slope, gates,
      poling: !!sample.poling, angles: swung, tips: sample.legs.map(l => l.tip && stage.toBody(l.tip)) as [V3?, V3?] as [V3 | undefined, V3 | undefined], gesture }, id, this.equipment, dt);
    this.level = stage.y;
    return { ...trunk, mounts, skis: worn(mounts), legs: settled.legs, arms };
  }
  /** Poles that turn him within the time of a gesture, the nearest first. */
  private gatesNow(f: Frame, c: Track, stage: Stage) {
    if (this.equipment.id !== "SL" && this.equipment.id !== "GS") return undefined;
    const speed = Math.max(3, f.speed ?? Math.hypot(f.vx ?? 0, f.vz ?? 0)), reach = BUSY * speed;
    return c.gates.filter(g => Math.abs(g.z - f.z) < reach + 2)
      .map(g => { const p = turningPole(g); return { id: g.id, side: turnSide(g), at: stage.toBody([p.x, stage.y, p.z]), speed }; })
      .filter(g => Math.abs(g.at[2]) < reach).sort((a, b) => a.at[2] - b.at[2]);
  }
  /** Where he looks: ahead on his way through the next gates, at the snow
   * there. Turn of the head toward +x and pitch (rad, down is positive). */
  private sight(f: Frame, c: Track, stage: Stage, eye: V3) {
    const v = f.speed ?? Math.hypot(f.vx ?? 0, f.vz ?? 0), ahead = clamp(v * SIGHT.time, SIGHT.near, SIGHT.far);
    // The point of the way `ahead` metres on: between gate centres.
    let from: V3 = [0, 0, 0], left = ahead, to: V3 = [0, 0, ahead];
    for (const g of c.gates) {
      if (g.z < f.z + 2) continue;
      const p = turningPole(g), at = stage.toBody([p.x, stage.y, p.z]), way = Math.hypot(at[0] - from[0], at[2] - from[2]);
      to = at;
      if (way >= left) { to = mix(from, at, left / way); break; }
      left -= way; from = at;
    }
    const x = to[0], z = Math.max(4, to[2]), drop = eye[1] - stage.ground(x, z);
    return { look: Math.atan2(x, z), down: Math.atan2(drop - .8, Math.hypot(x, z)) };
  }
}
