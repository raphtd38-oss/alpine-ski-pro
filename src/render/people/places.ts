import { courseCenterX, courseNetX, terrainHeight } from "../../game/course";
import { STAND, type FinishCompound } from "../../game/finish-compound";
import { fromStartFrame, startHeading } from "../../game/start-gate";
import type { Course, Quality } from "../../game/types";
import { rng } from "../geometry";
import { clothes, somebody, type Who } from "./cast";
import type { Manner, Place } from "./people";

/* Who stands where around the piste. Places only: no drawing here, so that the
 * tests can check that nobody stands on the piste or in the way of somebody else. */
export interface Standing { who: Who; place: Place; manner: Manner; /** Sets them apart from the others, 0 to 1. */ seed: number }

/** The public gets up for the last hundred metres and the runout; along the piste, as the racer passes. */
const CHEER_M = 170, PASSING_M = 75, START_M = 60;
/** The nets have a post every 24 m (World.fences): nobody stands right behind one. */
const NET_POST_M = 24, POST_CLEAR_M = .7;
/** Nobody stands on a steeper bank than this (metres per metre), nor closer to somebody else (m). */
const STEEP = .75, ROOM_M = .5;

/** The snow under somebody: how steep it is, and the height of their boots,
 * dug in like a step so that no heel stays in the air. */
function footing(height: (dx: number, dz: number) => number) {
  const steep = Math.hypot(height(.4, 0) - height(-.4, 0), height(0, .4) - height(0, -.4)) / .8;
  return { steep, y: height(0, 0) - steep * .13 };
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
        const across = s + (r() - .5) * .1, back = (row + .42) * STAND.rowDepth + (r() - .5) * .1;
        add(b.u - fu * back + fv * across, b.v - fv * back - fu * across, b.level + row * STAND.rowRise, b.facing, seat);
      }
  }
  // Standing public behind the mats, on both sides of the line.
  for (const side of [-1, 1]) for (const rank of [0, 1])
    for (let v = -34, seat = 0; v < (side === c.standSide ? 4 : 11); v += .66, seat++) {
      if (r() > .62 - rank * .2 || (side === c.standSide ? Math.abs(v + 7) < 2.4 : Math.abs(v - 1.5) < 4.4)) continue;
      // Measured from the mats, which open quickly uphill of the line.
      const open = Math.hypot(1, (c.lane(v + .2, side) - c.lane(v - .2, side)) / .4);
      const u = side * (c.lane(v, side) + (1.05 + rank * .78 + r() * .16) * open);
      add(u, v, footing((a, b) => c.ground(u + a, v + b)).y, Math.atan2(-side, -.75), seat);
    }
  return out;
}

/** Gate judges in pairs behind the nets, photographers, and public on the last slope. */
export function pistePeople(course: Course): Standing[] {
  const r = rng(6121), length = course.length, out: Standing[] = [];
  /** False where there is no room for them. */
  const stand = (z: number, side: number, off: number, who: Who, manner: Manner) => {
    const post = Math.round(z / NET_POST_M) * NET_POST_M;
    if (Math.abs(z - post) < POST_CLEAR_M) z = post + (z < post ? -POST_CLEAR_M : POST_CLEAR_M);
    const x = courseCenterX(z, course) + side * (courseNetX(z, side, course) + off), { steep, y } = footing((a, b) => terrainHeight(x + a, z + b, course));
    if (steep > STEEP || out.some(({ place }) => Math.hypot(place.x - x, place.z - z) < ROOM_M)) return false;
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
