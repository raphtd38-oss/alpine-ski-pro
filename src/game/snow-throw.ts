import { CRUMB, DUST, GRAIN, KINDS, type Kind, type Patch, type SnowCloud } from "./snow-cloud";
import type { SnowSurface } from "./surface";
import { clamp, type SkierState } from "./types";

/* Snow thrown by the skis (docs/NEIGE_PROJETEE.md). A ski ploughs the snow it
 * slides over sideways. All of it is worked out from the telemetry that a replay
 * keeps: the run and its replay throw the same snow. The physics is not touched. */

/** What the snow needs to know of the racer. */
export type SnowTelemetry = Pick<SkierState, "vx" | "vz" | "height"> & Partial<Pick<SkierState,
  "edge" | "heading" | "edgeLeft" | "edgeRight" | "skiYawLeft" | "skiYawRight" | "normalForceLeft" | "normalForceRight" | "landingShock" | "crashCause">>;

export interface SkiThrow {
  /** Snow that leaves the ski (kg/s). */
  mass: number;
  /** Side it leaves to: 1 towards (cos yaw, -sin yaw), the +X side of the ski. */
  side: -1 | 1;
  /** Speed it is thrown at (m/s) and how steeply (rad above the snow). */
  speed: number; rise: number;
  /** Direction the ski points to in the world (rad). */
  yaw: number;
  /** Fine snow that the wind of the ski lifts (kg/s), and snow that a landing
   * presses out on both sides (kg/s). */
  dust: number; splash: number;
}

/** Density of groomed race snow (kg/m³). */
export const DENSITY = 450;
/** Edge in the snow (m) and how deep a newton presses it (m): the solver sinks
 * its runners 5 mm under 500 N and 9 mm under 900 N. */
export const EDGE = 1.7;
const GIVE = 1e-5;
/** Edge angle (rad) from which the ski ploughs with its whole edge: flat, it
 * slides over the snow. */
const BITES = .3;
/** Share of the groove of a clean carve that flies off as crumbs. */
const CHIPS = .25;
/** Speed (m/s) the broken snow leaves at, before the slide of the ski is added.
 * An edge that slides under a load works for about the load times the slide. A
 * tenth of it, given to the snow it moves, makes 5 m/s whatever the load. */
const BURST = 5;
/** Fine snow lifted per metre of piste (kg). */
const LIFTED = .006;
/** Snow a landing presses out per second at full shock (kg/s). */
const SPLASH = 14;
/** The most a ski throws (kg/s): a full skid at speed. */
export const MOST = 30;
/** Speed (m/s) under which a racer throws nothing. */
const SLOWEST = 2.5;
/** The piste where nothing is said of it. */
export const FIRM = { ice: 0, depth: 0 };
/** How deep a ski sinks (m) under a load (N): ice gives less, a soft verge more. */
export const depthOf = (load: number, snow: Pick<SnowSurface, "ice" | "depth"> = FIRM) => clamp(load, 0, 3000) * GIVE * (1 - .6 * snow.ice) * (1 + 1.5 * snow.depth);

/** What one ski throws at this instant: 0 the ski on the -X side, 1 the other. */
export function thrownBySki(s: SnowTelemetry, ski: 0 | 1, snow: Pick<SnowSurface, "ice" | "depth"> = FIRM): SkiThrow {
  const edge = (ski ? s.edgeRight : s.edgeLeft) ?? s.edge ?? 0, yaw = (ski ? s.skiYawRight : s.skiYawLeft) ?? s.heading ?? 0;
  const load = clamp((ski ? s.normalForceRight : s.normalForceLeft) ?? 450, 0, 3000), pace = Math.hypot(s.vx, s.vz);
  const across = s.vx * Math.cos(yaw) - s.vz * Math.sin(yaw), along = Math.abs(s.vx * Math.sin(yaw) + s.vz * Math.cos(yaw)), slide = Math.abs(across);
  // Sliding sideways, the snow goes where the ski goes; carving, where its base faces.
  const push = across - .15 * Math.sign(edge), side = push < 0 ? -1 : 1, tilt = clamp(Math.abs(edge), .12, 1.2);
  if (!(pace > SLOWEST) || !(s.height <= .005) || s.crashCause) return { mass: 0, side, speed: 0, rise: 0, yaw, dust: 0, splash: 0 };
  const depth = depthOf(load, snow), bite = clamp(Math.max(Math.abs(edge) / BITES, slide / 3), .1, 1);
  const plough = EDGE * depth * slide * bite, chips = Math.abs(edge) > .12 ? CHIPS * along * depth * depth / (2 * Math.tan(tilt)) : 0;
  return { mass: Math.min(MOST, DENSITY * (plough + chips)), side, speed: BURST * Math.sqrt(bite) + Math.min(9, slide) * (.4 + Math.cos(tilt)), rise: clamp(tilt + .25, .5, 1.15), yaw,
    dust: LIFTED * pace * (1 - .6 * snow.ice) * (1 + 2 * snow.depth) * clamp(load / 300, 0, 1), splash: SPLASH * clamp(s.landingShock ?? 0, 0, 1.2) * clamp(load / 900, .2, 1) };
}
/** Snow that a part of a fallen racer digs out as it slides (kg/s): `width`
 * wide, `deep` in the snow (m), at `pace` (m/s). It stops with the slide. */
export function thrownByBody(width: number, deep: number, pace: number): number {
  return pace > .8 && deep > 0 ? Math.min(MOST, DENSITY * width * Math.min(.03, deep) * pace * .5) : 0;
}

/** Flakes drawn for a kilogram of snow: crumbs, grains, dust. */
const MADE = [60, 260, 55] as const;
export interface Point { x: number; y: number; z: number }

/** Where snow leaves from, drawing after drawing: a running edge, or a part of a
 * fallen racer. The flakes of a drawing left all along its time and its way, so
 * that their number and place do not depend on the frame rate. */
export class Outlet {
  private readonly owed = [0, 0, 0];
  private last?: readonly [Point, Point];
  constructor(private readonly cloud: SnowCloud, private readonly random: () => number, private readonly share: number) {}
  /** Nothing leaves until the next drawing. */
  stop() { this.last = undefined; }

  /** Flakes that `mass` kilograms a second make in `dt` seconds. */
  private many(kind: Kind, mass: number, dt: number) {
    const sum = this.owed[kind] + mass * MADE[kind] * this.share * this.cloud.room * dt, n = Math.floor(sum);
    this.owed[kind] = sum - n; return n;
  }
  /** Goes on to the edge from `tail` to `tip`, over the snow `on`, and throws
   * what left it on the way there. */
  throwFromSki(t: SkiThrow, tail: Point, tip: Point, on: Patch, vx: number, vz: number, dt: number) {
    const from = this.last, r = this.random; this.last = [tail, tip];
    // After a cut the way is unknown.
    if (!from || !(dt > 0) || Math.hypot(tail.x - from[0].x, tail.z - from[0].z) > 60 * dt + .5) return;
    const sin = Math.sin(t.yaw), cos = Math.cos(t.yaw), { slopeX: gx, slopeZ: gz } = on, steep = 1 / Math.hypot(1, gx, gz);
    // On the snow: along the ski, across it, and away from the snow.
    const climb = gx * sin + gz * cos, l = 1 / Math.hypot(1, climb), rises = gx * cos - gz * sin, w = 1 / Math.hypot(1, rises), run = vx * sin + vz * cos;
    const leave = (kind: Kind, side: number, speed: number, rise: number, drawn: number) => {
      const u = r(), s = .1 + .68 * (.5 * r() + .5 * r()), at = (a: number, b: number, c: number, d: number) => (a + (b - a) * s) * u + (c + (d - c) * s) * (1 - u);
      const x = at(from[0].x, from[1].x, tail.x, tip.x), z = at(from[0].z, from[1].z, tail.z, tip.z), pace = speed * (.3 + 1.2 * r() ** 2), up = rise * (.5 + r());
      const out = side * pace * Math.cos(up) * w, off = pace * Math.sin(up) * steep, on1 = run * drawn * r() * l;
      this.cloud.add(kind, x, on.height + gx * (x - on.x) + gz * (z - on.z) + .01 + .02 * r(), z,
        out * cos + on1 * sin - off * gx, out * rises + on1 * climb + off, -out * sin + on1 * cos - off * gz, on, vx, vz, u * dt);
    };
    for (const kind of KINDS) {
      for (let n = this.many(kind, t.mass, dt); n > 0; n--) leave(kind, t.side, kind === CRUMB ? .85 * t.speed : t.speed, t.rise, .14);
      if (t.splash > 0) for (let n = this.many(kind, t.splash, dt); n > 0; n--) leave(kind, r() < .5 ? -1 : 1, 3.2, .7, .2);
    }
    for (let n = this.many(DUST, 6 * t.dust, dt); n > 0; n--) leave(DUST, r() < .5 ? -1 : 1, .8, .8, .3);
  }
  /** The same for a part of a fallen racer that slides on the snow. */
  throwFromBody(p: Point, width: number, deep: number, on: Patch, dt: number) {
    const from = this.last?.[0], r = this.random; this.last = [p, p];
    if (!from || !(dt > 0)) return;
    const vx = (p.x - from.x) / dt, vz = (p.z - from.z) / dt, pace = Math.hypot(vx, vz), mass = thrownByBody(width, deep, pace);
    if (!mass || pace > 60) return;
    for (const kind of [CRUMB, GRAIN, DUST] as const) for (let n = this.many(kind, mass, dt); n > 0; n--) {
      const u = r(), way = .2 + .55 * r(), aside = (r() + r() - 1) * .35, x = from.x * u + p.x * (1 - u) + (r() - .5) * width, z = from.z * u + p.z * (1 - u) + (r() - .5) * width;
      const off = Math.min(4, pace * (.06 + .26 * r() ** 2)), ox = vx * way - vz * aside, oz = vz * way + vx * aside;
      this.cloud.add(kind, x, on.height + on.slopeX * (x - on.x) + on.slopeZ * (z - on.z) + .02, z, ox, on.slopeX * ox + on.slopeZ * oz + off, oz, on, vx, vz, u * dt);
    }
  }
}
