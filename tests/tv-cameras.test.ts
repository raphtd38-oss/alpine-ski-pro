import { beforeAll, describe, expect, it } from "vitest";
import { courseEdgeDistance, EQUIPMENT, gradient, terrainHeight } from "../src/game/course";
import { finishCompound } from "../src/game/finish-compound";
import { stepFinishRunout } from "../src/game/finish-runout";
import { NET_LANE } from "../src/game/soft-net";
import { filmingPlaces, filmingPlatforms, LENS, PLATFORM, TvCamera, type TvPicture, type V3 } from "../src/game/tv-camera";
import type { Course, Discipline, SkierState } from "../src/game/types";
import { drawnRun, loadCourse } from "./drawn-run";
import { Sight } from "./tv-sight";

/* What the television shows of a whole run, from the start gate until the racer has stopped behind the line. */
const DEG = 180 / Math.PI, RATE = 30, PELVIS = .8;
interface Moment { t: number; p: TvPicture; at: V3; z: number; held: TvPicture }

/** Where a point of the world is in the picture: -1 to 1 across and up. */
function inPicture({ eye, look, fov }: TvPicture, at: V3, aspect: number) {
  const f = look.map((x, k) => x - eye[k]), n = Math.hypot(...f), [fx, fy, fz] = f.map(x => x / n), flat = Math.hypot(fx, fz), d = at.map((x, k) => x - eye[k]);
  const right = [-fz / flat, 0, fx / flat], up = [-fy * fx / flat, flat, -fy * fz / flat], deep = d[0] * fx + d[1] * fy + d[2] * fz, half = Math.tan(fov / DEG / 2) * deep;
  return [(d[0] * right[0] + d[2] * right[2]) / half / aspect, (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / half];
}
function film(course: Course, id: Discipline) {
  const places = filmingPlaces(course), wide = new TvCamera(places, id), upright = new TvCamera(places, id), shots: Moment[] = [];
  const shoot = (t: number, x: number, z: number, height: number, vx: number, vz: number) => {
    const who = { at: [x, terrainHeight(x, z, course) + height + PELVIS, z] as V3, velocity: [vx, 0, vz] as V3, z, air: height };
    shots.push({ t, z, at: who.at, p: wide.update(who, 1 / RATE), held: upright.update(who, 1 / RATE, 390 / 844) });
  };
  let state!: SkierState, t = 0;
  drawnRun(id, (f, _course, _dt, own) => { state = own; shoot(t = f.t, f.x, f.z, f.height, f.vx!, f.vz!); }, { stride: 120 / RATE });
  for (let k = 1, since = 0; since < 7; k++) {
    since += 1 / 120;
    stepFinishRunout(state, course, EQUIPMENT[id], 1 / 120, since, 1, 0, 0);
    if (k % (120 / RATE) === 0) shoot(t + since, state.x, state.z, state.height, state.vx, state.vz);
  }
  return { shots, state };
}

describe("an operator", () => {
  it("shows the same picture, however many there are in a second", () => {
    // The racer swings from side to side at 20 m/s, past an operator 40 m from his line.
    const places = [{ eye: [40, 5, 120] as V3, tall: 5, from: 0 }], swing = 2 * Math.PI / 3;
    const end = (rate: number) => {
      const camera = new TvCamera(places, "GS"); let p!: TvPicture;
      for (let k = 0; k <= 5 * rate; k++) { const t = k / rate; p = camera.update({ at: [4 * Math.sin(swing * t), .8, 20 * t], velocity: [4 * swing * Math.cos(swing * t), 0, 20], z: 20 * t, air: 0 }, 1 / rate); }
      return p;
    };
    const at: V3 = [4 * Math.sin(swing * 5), .8, 100], many = end(240), [x, y] = inPicture(many, at, 16 / 9);
    for (const rate of [30, 60, 144]) {
      const p = end(rate), [a, b] = inPicture(p, at, 16 / 9);
      expect(Math.hypot(a - x, b - y), `${rate} a second`).toBeLessThan(.02);
      expect(p.fov / many.fov).toBeCloseTo(1, 2);
    }
  });
});

describe.each(["SL", "GS", "SG", "DH"] as const)("the television of the %s", id => {
  let course!: Course, shots: Moment[], state: SkierState, sight: Sight;
  beforeAll(async () => {
    course = await loadCourse(id);
    ({ shots, state } = film(course, id));
    sight = new Sight(course);
    sight.raise(filmingPlatforms(course));
  }, 120_000);

  it("shows the racer large, whole, and well inside the picture", () => {
    // On a wide screen, and on a telephone held upright, where his skis fill the width.
    for (const [aspect, pick, usual] of [[16 / 9, (m: Moment) => m.p, .28], [390 / 844, (m: Moment) => m.held, .14]] as const) {
      const tall: number[] = []; let out = 0;
      for (const m of shots) {
        const p = pick(m), feet = inPicture(p, [m.at[0], m.at[1] - PELVIS, m.at[2]], aspect), head = inPicture(p, [m.at[0], m.at[1] + .5, m.at[2]], aspect);
        tall.push((head[1] - feet[1]) / 2);
        out = Math.max(out, ...[...feet, ...head].map(Math.abs));
      }
      tall.sort((a, b) => a - b);
      expect(tall[0]).toBeGreaterThan(.13);
      expect(tall[tall.length >> 1]).toBeGreaterThan(usual);
      expect(out).toBeLessThan(.8);
    }
  });
  it("sees him: no tree, no spectator, no snow, no arch between them", () => {
    const nets = filmingPlaces(course).map(p => sight.nets(p.eye)), hidden = new Map<string, number>(); let net = 0;
    for (const m of shots) {
      for (const by of [-.6, 0, .45].map(h => sight.hides(m.p.eye, [m.at[0], m.at[1] + h, m.at[2]]))) if (by) hidden.set(by, (hidden.get(by) ?? 0) + 1 / 3);
      if (sight.throughNet(m.p.eye, m.at, nets[m.p.shot])) net++;
    }
    for (const [by, n] of hidden) expect(n / shots.length, by).toBeLessThan(by === "snow" ? .01 : .003);
    expect(net / shots.length).toBeLessThan(.03);
  });
  it("ends on a racer who stands upright, his skis across the slope", () => {
    const [gx, gz] = gradient(state.x, state.z, course), skis = state.heading + (state.mechanics!.attack ?? 0);
    expect(Math.hypot(state.vx, state.vz)).toBe(0);
    expect(Math.abs(Math.sin(skis) * gx + Math.cos(skis) * gz)).toBeLessThan(.11);
    expect(state.athlete!.pose!.flex * DEG).toBeLessThan(25);
  });
  it("leaves each operator the time to film, and never whips round", () => {
    const cuts = shots.filter(m => m.p.cut).map(m => m.t), end = shots[shots.length - 1].t;
    expect(shots.filter(m => m.p.cut).map(m => m.p.shot)).toEqual(filmingPlaces(course).map((_, k) => k));
    cuts.forEach((t, k) => { const long = (cuts[k + 1] ?? end) - t; expect(long, `shot ${k}`).toBeGreaterThan(3.3); expect(long, `shot ${k}`).toBeLessThan(13); });
    let last: number[] | undefined, was: number | undefined;
    for (const m of shots) {
      const d = m.p.look.map((x, k) => x - m.p.eye[k]), n = Math.hypot(...d), way = d.map(x => x / n);
      if (m.p.cut) was = undefined;
      else if (last) {
        const turn = Math.acos(Math.min(1, way[0] * last[0] + way[1] * last[1] + way[2] * last[2])) * DEG * RATE;
        expect(turn).toBeLessThan(110);
        // Its speed changes smoothly: by less than half a picture a second from one frame to the next.
        if (was !== undefined) expect(Math.abs(turn - was) / m.p.fov).toBeLessThan(.6);
        was = turn;
      }
      last = way;
      expect(m.p.fov).toBeGreaterThan(LENS[0]);
      expect(m.p.fov).toBeLessThan(LENS[1]);
    }
  });
  it("has its platforms behind the lane of the nets, and nothing in them", () => {
    const { line, free } = finishCompound(course), free4 = new Sight(course, false);
    for (const p of filmingPlatforms(course)) {
      expect(free4.room(p.x, p.z, ["pylon", "house", "person", "finish"]), `z ${p.z}`).toBeGreaterThan(PLATFORM.half + .8);
      if (p.z < line.z) expect(courseEdgeDistance(p.x, p.z, course), `z ${p.z}`).toBeGreaterThan(p.z < 62 ? 4.4 : NET_LANE);
      else expect(free(p.x - line.x, p.z - line.z, PLATFORM.half + .5)).toBe(true);
    }
  });
});
