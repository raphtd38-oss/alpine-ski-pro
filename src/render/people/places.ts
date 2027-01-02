import { courseCenterX, courseEdgeDistance, courseNetX, terrainHeight } from "../../game/course";
import { FUNNEL_M, onPlot, STAND, type FinishCompound, type Plot } from "../../game/finish-compound";
import { netGive } from "../../game/soft-net";
import { fromStartFrame, startHeading } from "../../game/start-gate";
import { filmingPlaces, filmingPlatforms, PLATFORM } from "../../game/tv-camera";
import type { Course, Quality } from "../../game/types";
import { rng } from "../geometry";
import { FILMING, TENTS, TIMING, type Worker } from "../finish-plan";
import { clothes, somebody, type Who } from "./cast";
import type { Manner, Place } from "./people";

/* Who stands where around the piste. Places only: no drawing here, so that the
 * tests can check that nobody stands on the piste or in the way of somebody else. */
export interface Standing { who: Who; place: Place; manner: Manner; /** Sets them apart from the others, 0 to 1. */ seed: number; /** Another gesture than their quiet one. */ gesture?: string }

/** The public gets up for the last hundred metres and the runout; along the piste, as the racer passes. */
const CHEER_M = 170, PASSING_M = 75, START_M = 60;
/** Nobody stands on a steeper bank than this (metres per metre), nor closer to somebody else (m). */
const STEEP = .75, ROOM_M = .5;
/** Nor under the scaffold of a television operator, nor right against it (m from its middle). */
const SCAFFOLD_M = 2.2;

/** The snow under somebody: how steep it is, and the height of their boots,
 * dug in like a step so that no heel stays in the air. */
function footing(height: (dx: number, dz: number) => number) {
  const steep = Math.hypot(height(.4, 0) - height(-.4, 0), height(0, .4) - height(0, -.4)) / .8;
  let y = height(0, 0) - steep * .13;
  // Off the groomed piste the snow is not flat, even under two boots.
  for (let k = 0; k < 8; k++) y = Math.min(y, height(.13 * Math.cos(k * Math.PI / 4), .13 * Math.sin(k * Math.PI / 4)));
  return { steep, y };
}

/** Public in the stands and along the fence of the finish. */
export function finishPublic(course: Course, c: FinishCompound, quality: Quality): Standing[] {
  const r = rng(9120), out: Standing[] = [], ahead: Who[] = [];
  let beside: Who[] = [];
  const add = (u: number, v: number, y: number, yaw: number, seat = 0) => {
    // Neither the neighbour nor the one in front is the same person.
    const who = somebody(r, [...beside, ahead[seat], ahead[seat + 1]]);
    beside = [beside[beside.length - 1], who].filter(Boolean); ahead[seat] = who;
    out.push({ who, place: { x: c.line.x + u, y, z: c.line.z + v, yaw: yaw + (r() - .5) * .4 },
      manner: { clothes: clothes(r, who), size: .95 + r() * .09, watch: .7 + r() * .3, reach: CHEER_M }, seed: r() });
  };
  const share = quality === "low" ? .5 : .82;
  for (const b of [...c.sideStand, ...c.endStand]) {
    const fu = Math.sin(b.facing), fv = Math.cos(b.facing);
    for (let row = 0; row < STAND.rows; row++)
      for (let s = -STAND.width / 2 + .45, seat = 0; s < STAND.width / 2 - .3; s += .6, seat++) {
        // The middle aisle stays free, and seats fill from the front.
        if (Math.abs(s) < .55 || r() > share - row * .018) continue;
        // Before their bench, not in it.
        const across = s + (r() - .5) * .1, back = (row + .31) * STAND.rowDepth + (r() - .5) * .1;
        add(b.u - fu * back + fv * across, b.v - fv * back - fu * across, b.level + row * STAND.rowRise, b.facing, seat);
      }
  }
  // Standing public behind the mats, on both sides of the line.
  for (const side of [-1, 1]) for (const rank of [0, 1])
    for (let v = -34, seat = 0; v < (side === c.standSide ? 4 : 11); v += .66, seat++) {
      if (r() > .62 - rank * .2) continue;
      // Measured from the mats, which open quickly uphill of the line.
      const open = Math.hypot(1, (c.lane(v + .2, side) - c.lane(v - .2, side)) / .4);
      const u = side * (c.lane(v, side) + (1.05 + rank * .78 + r() * .16) * open);
      if (c.free(u, v, .55)) add(u, v, footing((a, b) => c.ground(u + a, v + b)).y, Math.atan2(-side, -.75), seat);
    }
  return out;
}

/** Height of the floor of the timekeepers' cabin over its frame (m). */
const CABIN_FLOOR = .10;
/** Those who work at the finish: in the tents, in the cabin, on the tower, by the stage and at the line. */
export function finishStaff(c: FinishCompound): Standing[] {
  const r = rng(733), out: Standing[] = [];
  const add = ({ who, gesture, clothes: wear, watch }: Omit<Worker, "x" | "z" | "yaw">, u: number, v: number, y: number, yaw: number) => out.push({ who, gesture,
    place: { x: c.line.x + u, y, z: c.line.z + v, yaw }, manner: { size: .97 + r() * .06, watch: watch ?? .5, ...wear && { clothes: wear } }, seed: r() });
  const crew = (p: Plot, up: number, workers: readonly Worker[]) => { for (const w of workers) add(w, ...onPlot(p, w.x, w.z), p.level + up, p.yaw + w.yaw); };
  c.tents.forEach((p, k) => crew(p, 0, TENTS[k % TENTS.length].crew));
  crew(c.cabin, CABIN_FLOOR, TIMING);
  crew(c.tower, 0, FILMING);
  // In the snow: photographers along the mats on both sides of the stage, off the snow banked up for it, and a worker with his rake behind the line.
  const snow = (who: Who, u: number, v: number, yaw: number) => add({ who, watch: 1 }, u, v, footing((a, b) => c.snow(u + a, v + b)).y, yaw);
  for (const [way, crew] of [[-1, ["photo"]], [1, ["operator", "photo"]]] as const) {
    let first = 5;
    const at = (along: number) => c.besideStage(way * along, 1.3), bare = ({ u, v }: { u: number; v: number }) => c.snow(u, v) < c.ground(u, v) + .02;
    while (first < 9 && !bare(at(first))) first++;
    // They look at where the racers stop.
    crew.forEach((who, k) => { const { u, v } = at(first + k); snow(who, u, v, Math.atan2(-u, c.end * .6 - v) + (r() - .5) * .3); });
  }
  snow("worker", -c.standSide * (c.lane(-4.5, -c.standSide) + 1.3), -4.5, c.standSide * Math.PI / 2);
  return out;
}

/** Gate judges in pairs behind the nets, photographers, and public on the last slope: behind the lane where the
 * nets bring a racer who runs into them to a stop. */
export function pistePeople(course: Course): Standing[] {
  const r = rng(6121), length = course.length, out: Standing[] = [], scaffolds = filmingPlatforms(course);
  /** `off`: metres behind that lane. False where there is no room for them. */
  const stand = (z: number, side: number, off: number, who: Who, manner: Manner) => {
    // The padded lane of the finish leaves the line of the nets: behind them, one would be on the snow of the racers.
    if (z > length - FUNNEL_M - 2) return false;
    off += Math.max(0, netGive(z, course));
    let x = courseCenterX(z, course) + side * (courseNetX(z, side, course) + off);
    // Where the nets run aslant they are nearer than straight across.
    for (let k = 0; k < 60 && courseEdgeDistance(x, z, course) < off; k++) x += side * .2;
    const { steep, y } = footing((a, b) => terrainHeight(x + a, z + b, course));
    if (steep > STEEP || courseEdgeDistance(x, z, course) < off - .3 || out.some(({ place }) => Math.hypot(place.x - x, place.z - z) < ROOM_M)
      || scaffolds.some(p => Math.hypot(p.x - x, p.z - z) < SCAFFOLD_M)) return false;
    // Facing up the hill and into the piste, as the racer arrives.
    out.push({ who, place: { x, y, z, yaw: Math.atan2(-side * .8, -1) + (r() - .5) * .4 }, manner: { size: .97 + r() * .06, ...manner }, seed: r() });
    return true;
  };
  course.gates.forEach((gate, i) => {
    if (i % 2) return;
    let side = Math.sign(gate.x - courseCenterX(gate.z, course)) || 1;
    if (!stand(gate.z + 3, side, 1.3, "judge", { watch: .8 }) && stand(gate.z + 3, -side, 1.3, "judge", { watch: .8 })) side = -side;
    stand(gate.z + 4.1, side, 1.9, "worker", { watch: .9 });
    if (i % 8 === 4) stand(gate.z + 7, -side, .9, "photo", {});
  });
  for (let z = Math.max(60, length - 420); z < length - 48; z += 9 + r() * 14) {
    const side = r() < .5 ? -1 : 1, group = 2 + Math.floor(r() * 7);
    let last: Who[] = [];
    for (let k = 0; k < group; k++) {
      const who = somebody(r, last);
      last = [last[last.length - 1], who].filter(Boolean);
      stand(z + k * .66, side, 1.1 + r() * 1.6, who, { clothes: clothes(r, who), reach: PASSING_M });
    }
  }
  return out;
}

/** Team staff and public behind the mats on both sides of the first metres.
 * `ground`: height in the start frame; `half`, `front`: half width and front of the start house (m). */
export function startPublic(course: Course, ground: (x: number, z: number) => number, half: number, front: number): Standing[] {
  const r = rng(411), out: Standing[] = [], heading = startHeading(course.id);
  for (const s of [-1, 1]) {
    let last: Who[] = [];
    for (let z = front + 3; z < front + 17; z += .8 + r() * 1.1) {
      const x = s * (half + 2.6 + Math.pow(Math.max(0, z - front - 2.5) / 15, 1.5) * 5.5 + r() * 1.6), [wx, wz] = fromStartFrame(course.id, x, z);
      const who = r() < .22 ? r() < .5 ? "worker" : "photo" : somebody(r, last), works = who === "worker" || who === "photo";
      last = [last[last.length - 1], who].filter(Boolean);
      out.push({ who, place: { x: wx, y: footing((a, b) => ground(x + a, z + b)).y, z: wz, yaw: heading + Math.atan2(-s, -.35) + (r() - .5) * .5 },
        manner: works ? {} : { clothes: clothes(r, who), size: .95 + r() * .09, reach: START_M }, seed: r() });
    }
  }
  return out;
}

/** From the axis of an operator's tripod back to the middle of his hips (m): the gesture holds the two bars of the camera. */
export const AT_THE_BARS = .965;
/** The television operators, each on his platform, behind his camera. */
export function filmingCrew(course: Course): Standing[] {
  const r = rng(4177), dark = ["#1f2226", "#22303c", "#2b2d31", "#1d2b3f"], hats = ["#5a636d", "#17191d", "#8f2b2b", "#33424f"];
  return filmingPlatforms(course).map(({ yaw, level }, k) => {
    const [x, , z] = filmingPlaces(course)[k].eye;
    return { who: "coach", gesture: "film", place: { x: x - Math.sin(yaw) * AT_THE_BARS, y: level, z: z - Math.cos(yaw) * AT_THE_BARS, yaw },
      manner: { size: .98 + r() * .04, watch: 0, clothes: { jacket: dark[Math.floor(r() * 4)], trousers: "#17191d", hat: hats[Math.floor(r() * 4)] } }, seed: r() };
  });
}
/** Points of the snow where somebody or a scaffold stands: no tree grows its branches there. */
export const trodden = (course: Course): { x: number; z: number }[] => [...pistePeople(course).map(p => p.place),
  ...filmingPlatforms(course).flatMap(({ x, z, yaw }) => [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ({
    x: x + PLATFORM.half * (a * Math.cos(yaw) + b * Math.sin(yaw)), z: z + PLATFORM.half * (b * Math.cos(yaw) - a * Math.sin(yaw)) })))];
