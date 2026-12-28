import * as pc from "playcanvas";
import { terrainHeight } from "../game/course";
import type { Patch } from "../game/snow-cloud";
import { cutOf, rowOf, slideRow, strayRow } from "../game/ski-track";
import { Outlet, thrownBySki } from "../game/snow-throw";
import { sampleSnowSurface } from "../game/surface";
import type { Course, Quality, SkierState, Weather } from "../game/types";
import { rng } from "./geometry";
import type { Racer } from "./racer/racer";
import { SkiTracks } from "./ski-tracks";
import { SnowFall, type Roof } from "./snow-fall";
import { CROWD, SnowSpray } from "./snow-spray";

/** Outlets of snow: both skis, then the parts of a fallen racer. */
const PARTS = 40;
const SEED = 20261116;
/** What is left of the direct light of the sun behind the clouds. */
const COVERED = .12;
/** What of the racer is on the snow. */
export type OnSnow = Pick<Racer, "skiEdges" | "onSnow">;

/** The snow that moves: what the racer throws, live or in a replay, the tracks he
 * leaves, and what falls from the sky (docs/NEIGE_PROJETEE.md). */
export class SnowEffects {
  readonly root = new pc.Entity("Snow effects");
  /** Snow in the air. */
  readonly spray: SnowSpray;
  readonly tracks: SkiTracks;
  /** Falling snow, in the weather that has some. */
  readonly fall?: SnowFall;
  private readonly outlets: Outlet[];
  private random = rng(SEED);

  constructor(app: pc.AppBase, private readonly c: Course, quality: Quality, camera: pc.Entity, sun: pc.Vec3, private readonly weather: Weather,
    /** Share of the sun that the mountains leave at a point. */
    private readonly sunlight: (x: number, z: number) => number,
    /** Where no snow falls. */
    roof?: Roof) {
    app.root.addChild(this.root);
    const direct = weather === "clear" ? 1 : COVERED;
    this.tracks = new SkiTracks(app, this.root, quality, sun, direct, 3);
    this.spray = new SnowSpray(app, this.root, camera, sun, direct, quality, () => this.random());
    if (weather === "snow") this.fall = new SnowFall(app, this.root, camera, quality, roof);
    this.outlets = Array.from({ length: PARTS }, () => new Outlet(this.spray.cloud, () => this.random(), CROWD[quality] / CROWD.high));
  }

  /** Goes on by `dt` seconds of the race: none while it is paused. `underway`:
   * the racer is on his way, live or in a replay. */
  update(s: SkierState, dt: number, underway: boolean, racer: OnSnow) {
    if (!(dt > 0)) return;
    dt = Math.min(.25, dt);
    if (!underway || s.height > .005) { for (const o of this.outlets) o.stop(); for (const lane of this.tracks.lanes) lane.stop(); }
    else if (s.crashCause) this.slide(s, dt, racer);
    else this.ski(s, dt, racer);
    this.spray.step(dt); this.fall?.step(dt);
  }
  private readonly heightAt = (x: number, z: number) => terrainHeight(x, z, this.c);
  private light(s: SkierState) { return this.spray.light = this.sunlight(s.x, s.z); }
  /** The snow around a point, as a plane. */
  private patch(x: number, z: number): Patch {
    const height = this.heightAt(x, z), step = .5;
    return { x, z, height, slopeX: (this.heightAt(x + step, z) - height) / step, slopeZ: (this.heightAt(x, z + step) - height) / step };
  }

  private ski(s: SkierState, dt: number, racer: OnSnow) {
    const snow = sampleSnowSurface(s.x, s.z, this.c, this.weather), light = this.light(s), { lanes } = this.tracks;
    racer.skiEdges().forEach(([tail, tip], i) => {
      const ski = i as 0 | 1, cut = cutOf(s, ski, snow);
      this.outlets[i].throwFromSki(thrownBySki(s, ski, snow), tail, tip, this.patch(.5 * (tail.x + tip.x), .5 * (tail.z + tip.z)), s.vx, s.vz, dt);
      if (cut) lanes[i].go(tail, cut.side, cut.tilt > .12 || cut.swept > .08, rowOf(cut), this.heightAt, light, snow.ice); else lanes[i].stop();
    });
    for (let i = 2; i < PARTS; i++) this.outlets[i].stop();
    lanes[2].stop();
  }
  /** A fallen racer slides on what of him is on the snow, and so does a ski that
   * came off, on its own. */
  private slide(s: SkierState, dt: number, racer: OnSnow) {
    const on = this.patch(s.x, s.z), light = this.light(s), { lanes } = this.tracks, pace = Math.hypot(s.vx, s.vz), sin = s.vx / (pace || 1), cos = s.vz / (pace || 1);
    let left = -Infinity, right = Infinity;
    const parts = racer.onSnow();
    for (const i of [0, 1]) {
      this.outlets[i].stop();
      const ski = parts.at(3 * i - 5);
      if (ski?.free && ski.touches) lanes[i].go(ski, 1, false, strayRow, this.heightAt, light, 0); else lanes[i].stop();
    }
    parts.forEach((part, k) => {
      const outlet = this.outlets[k + 2];
      if (!part.touches) { outlet.stop(); return; }
      outlet.throwFromBody(part, part.width, part.digs, part.free ? this.patch(part.x, part.z) : on, dt);
      if (part.free) return;
      const aside = (part.x - s.x) * cos - (part.z - s.z) * sin; left = Math.max(left, aside + .5 * part.width); right = Math.min(right, aside - .5 * part.width);
    });
    if (pace < .7 || left <= right) { lanes[2].stop(); return; }
    const middle = .5 * (left + right); lanes[2].go({ x: s.x + middle * cos, z: s.z - middle * sin }, 1, false, slideRow(left - right), this.heightAt, light, 0);
  }
  reset() {
    this.random = rng(SEED);
    for (const outlet of this.outlets) outlet.stop();
    this.tracks.reset(); this.spray.reset(); this.fall?.reset();
  }
  destroy() { this.fall?.destroy(); this.spray.destroy(); this.tracks.destroy(); this.root.destroy(); }
}
