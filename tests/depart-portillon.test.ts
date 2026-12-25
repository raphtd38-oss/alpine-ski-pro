// The start: a level deck that drops into the slope just past the wand, a
// racer who waits leaning on his planted poles, and pushes that move him:
// docs/DEPART.md.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, COURSES, EQUIPMENT, terrainHeight } from "../src/game/course";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { holdStart } from "../src/game/athlete/dynamics";
import { JOINT, RAD } from "../src/game/athlete/anatomy";
import { planStartBroadcast, type StartBroadcastShot } from "../src/render/worldcup-start-broadcast";
import { ALPINE_START_GATE, fromStartFrame, startGateAngle, startHeading, startPose, START_STANCE_Z, toStartFrame } from "../src/game/start-gate";
import type { Discipline, SkierState } from "../src/game/types";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};
const load = (d: Discipline) => configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), d);

/** One tick of the start, seen in the start frame. */
interface Tick { t: number; along: number; lateral: number; kmh: number; phase?: string; trunk: number;
  skis: { knee: number; shoulder: number; elbow: number; force: number; yaw: number; tip?: [number, number, number] }[] }
/** The ten seconds in the gate, then `seconds` of racing with the game's own
 * push and no key pressed. The signal is at t = 0. */
function start(d: Discipline, seconds = 3.2) {
  const c = COURSES[d], s: SkierState = Object.assign(initialState(), startPose(d)), ticks: Tick[] = [];
  const note = (t: number) => {
    const [lateral, along] = toStartFrame(d, s.x, s.z), m = s.mechanics!;
    ticks.push({ t, along, lateral, kmh: Math.hypot(s.vx, s.vz) * 3.6, phase: m.arms?.phase, trunk: m.trunk.angle, skis: m.skis.map(k => ({
      knee: k.knee, shoulder: k.shoulder.angle, elbow: k.elbow.angle, force: k.poleForce, yaw: k.yaw,
      ...(k.anchor && { tip: [...toStartFrame(d, k.anchor.x, k.anchor.z), k.anchor.y - terrainHeight(k.anchor.x, k.anchor.z, c)] as [number, number, number] }) })) });
  };
  for (let i = Math.round(10 / FIXED_DT); i >= 0; i--) { holdStart(s, c, i * FIXED_DT, FIXED_DT); note(-i * FIXED_DT); }
  const waited = [s.x, s.z, s.vx, s.vz];
  let wand = Infinity;
  for (let i = 1; i <= seconds / FIXED_DT; i++) {
    stepPhysics(s, { steer: 0, tuck: false, brake: false, jump: false, push: i * FIXED_DT <= 2.6 }, EQUIPMENT[d], c, FIXED_DT);
    note(i * FIXED_DT);
    if (wand === Infinity && startGateAngle(d, s.z, s.x) >= ALPINE_START_GATE.triggerAngle) wand = i * FIXED_DT;
  }
  return { ticks, waited, wand, waiting: ticks.filter(k => k.t <= 0), racing: ticks.filter(k => k.t > 0) };
}

/** Where a point given in the start frame (lateral, along, metres above the
 * snow) lands in a 16:9 picture of this shot: 0, 0 is the centre, 1 an edge. */
function framed(d: Discipline, shot: StartBroadcastShot, lateral: number, along: number, above: number) {
  const world = (l: number, a: number, h: number) => { const [x, z] = fromStartFrame(d, l, a); return [x, terrainHeight(x, z, COURSES[d]) + h, z]; };
  const minus = (p: number[], q: number[]) => p.map((v, i) => v - q[i]), dot = (p: number[], q: number[]) => p.reduce((sum, v, i) => sum + v * q[i], 0);
  const unit = (p: number[]) => p.map(v => v / Math.hypot(...p)), cross = ([a, b, c]: number[], [x, y, z]: number[]) => [b * z - c * y, c * x - a * z, a * y - b * x];
  const eye = world(shot.cameraX, shot.cameraZ, shot.heightAboveSnowM);
  const ahead = unit(minus(world(shot.focusX, shot.focusZ, shot.focusAboveSnowM), eye)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
  const to = minus(world(lateral, along, above), eye), depth = dot(to, ahead), half = Math.tan(shot.fovDeg * RAD / 2) * depth;
  return { depth, x: Math.abs(dot(to, right) / (half * 16 / 9)), y: Math.abs(dot(to, up) / half) };
}

describe("television shots of the start", () => {
  let run: ReturnType<typeof start>;
  beforeAll(async () => { await load("SG"); run = start("SG", 2.1); });
  /** Head and hands of the racer in the reduced body, `t` seconds after the signal. */
  const racer = (t: number) => {
    const k = run.ticks[Math.round((t + 10) / FIXED_DT)], hip = 1.02 - .1 * Math.sin(k.trunk);
    return { along: k.along, head: [0, k.along - .1 + .62 * Math.sin(k.trunk), hip + .62 * Math.cos(k.trunk) + .1], feet: [0, k.along, 0] };
  };
  it("keeps the head of racer 27 in the picture whenever he is the subject", () => {
    for (const t of [-9.6, -9, -2.7, -2, -1.7, -1, -.45, 0, .3, .6, .9, 1.2, 1.5, 1.8, 2.05]) {
      const { along, head: [lateral, z, above] } = racer(t), shot = planStartBroadcast(t, along)!, at = framed("SG", shot, lateral, z, above);
      expect(at.depth, `${shot.name} at ${t} s`).toBeGreaterThan(.5);
      expect(Math.max(at.x, at.y), `${shot.name} at ${t} s`).toBeLessThan(.85);
    }
  });
  it("shows him from head to skis as he leaves, larger and larger", () => {
    const height = (t: number) => {
      const { along, head, feet } = racer(t), shot = planStartBroadcast(t, along)!;
      const [top, bottom] = [head, feet].map(([l, a, h]) => framed("SG", shot, l, a, h));
      for (const at of [top, bottom]) expect(Math.max(at.x, at.y), `${t} s`).toBeLessThan(.9);
      return top.y + bottom.y;
    };
    expect(height(.1)).toBeGreaterThan(.55);
    expect(height(1.8)).toBeGreaterThan(height(.1));
  });
});

describe.each(["SL", "GS", "SG", "DH"] as const)("start of the %s", d => {
  let run: ReturnType<typeof start>;
  beforeAll(async () => { await load(d); run = start(d); });

  it("stands on a level deck that drops into the slope just past the wand", () => {
    const c = COURSES[d], at = (along: number, lateral = 0) => { const [x, z] = fromStartFrame(d, lateral, along); return terrainHeight(x, z, c); };
    const deck = at(START_STANCE_Z);
    for (const along of [-2, 0, 2, 3.5, ALPINE_START_GATE.z]) for (const lateral of [-3, 0, 3]) expect(Math.abs(at(along, lateral) - deck)).toBeLessThan(.01);
    // Grade over one metre: the ramp, then no flat and no wall before 12 m.
    const grade = (along: number) => at(along) - at(along + 1);
    expect(grade(5)).toBeGreaterThan(.09);
    for (let along = 5.5; along < 12; along += .5) { expect(grade(along)).toBeGreaterThan(.09); expect(grade(along)).toBeLessThan(.70); }
  });

  it("waits without moving, skis aligned, on poles planted beyond the wand", () => {
    const { x, z } = startPose(d);
    expect(run.waited).toEqual([x, z, 0, 0]);
    for (const k of run.waiting) for (const [i, ski] of k.skis.entries()) {
      expect(ski.yaw).toBeCloseTo(startHeading(d), 6);
      const [lateral, along, above] = ski.tip!;
      expect(along).toBeGreaterThan(ALPINE_START_GATE.z + .2);
      expect(Math.abs(above)).toBeLessThan(.001);
      expect((i === 0 ? -1 : 1) * lateral).toBeGreaterThan(.3);
    }
  });

  it("moves without a jump from the wait to the last push", () => {
    const fastest = { trunk: 0, knee: 0, elbow: 0, shoulder: 0 };
    run.ticks.reduce((p, k) => {
      const rate = (key: keyof typeof fastest, a: number, b: number) => { fastest[key] = Math.max(fastest[key], Math.abs(a - b) / FIXED_DT); };
      rate("trunk", k.trunk, p.trunk);
      for (const [i, ski] of k.skis.entries()) for (const key of ["knee", "elbow", "shoulder"] as const) rate(key, ski[key], p.skis[i][key]);
      return k;
    });
    // Joint speeds (rad/s). At 25 km/h a hand held on its planted pole goes
    // back at 7 m/s, .5 m from the shoulder.
    expect(fastest.trunk).toBeLessThan(4);
    expect(fastest.knee).toBeLessThan(8);
    expect(fastest.elbow).toBeLessThan(8);
    expect(fastest.shoulder).toBeLessThan(16);
  });

  it("holds each tip in its hole while the body passes, both arms together", () => {
    // One entry per push and arm: from the strike to the hand letting go.
    const arm = (i: number) => {
      const pushes: Tick[][] = [];
      run.ticks.forEach((k, n) => { if (k.skis[i].tip) (run.ticks[n - 1]?.skis[i].tip ? pushes : (pushes.push([]), pushes)).at(-1)!.push(k); });
      return pushes;
    };
    const [right, left] = [arm(0), arm(1)];
    expect(right.length).toBeGreaterThanOrEqual(2);
    expect(left.length).toBe(right.length);
    for (const [n, push] of right.entries()) {
      expect(Math.abs(push[0].t - left[n][0].t)).toBeLessThan(.05);
      expect(Math.abs(push.at(-1)!.t - left[n].at(-1)!.t)).toBeLessThan(.05);
    }
    for (const [i, pushes] of [right, left].entries()) for (const push of pushes) {
      const ski = push.map(k => k.skis[i]);
      for (const { tip } of ski) for (const [k, m] of tip!.entries()) expect(m).toBeCloseTo(ski[0].tip![k], 6);
      // The hand passes the hip and lets go behind it.
      expect(ski.at(-1)!.shoulder / RAD).toBeLessThan(-35);
      expect(Math.max(...ski.map(k => k.force))).toBeGreaterThan(100);
      expect(Math.max(...ski.map(k => k.force))).toBeLessThan(400);
    }
  });

  it("opens the wand at once and never crawls", () => {
    const at = (t: number) => run.racing[Math.round(t / FIXED_DT) - 1].kmh;
    console.log(d, `baguette ${run.wand.toFixed(2)} s ; km/h à 0,5/1/1,5/2/2,5/3 s : ${[.5, 1, 1.5, 2, 2.5, 3].map(t => at(t).toFixed(1)).join(" ")} ; ${run.racing.at(-1)!.along.toFixed(1)} m`);
    expect(run.wand).toBeLessThan(.6);
    // Before the start ramp and the pushes: 1 to 4 km/h after one second, 3 to
    // 14 after three.
    expect(at(1)).toBeGreaterThan(10);
    expect(at(2)).toBeGreaterThan(17);
    expect(at(3)).toBeGreaterThan(22);
    for (let t = .5; t < 3; t += .25) expect(at(t + .25)).toBeGreaterThan(at(t));
  });
});

describe("times run before the start ramp", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it.each([["SL", "sl-measured:v2:finish-v4"], ["GS", "gs-measured:v3:finish-v4"], ["SG", "cortina-2026:veneto-lidar-v6"], ["DH", "dh-measured:v3:finish-v4"]] as const)(
    "keeps the career totals but not the times (%s)", async (d, key) => {
      const run = { time: 90, valid: true, missed: 0, splits: [], course: d, equipment: d, date: "2026-12-23T10:00:00Z" };
      const map = new Map([[`alpine-ski-pro:${key}`, JSON.stringify({ version: 1, name: "Léa", xp: 340, completed: 7, records: { [d]: [run] }, ghosts: {} })]]);
      vi.stubGlobal("localStorage", { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v) });
      const storage = await import("../src/game/storage");
      if (d === "SG") storage.useVenetoProgressNamespace(storage.VENETO_TODAY); else storage.useMeasuredProgressNamespace(d);
      storage.useFinishTimingNamespace();
      const progress = new storage.Progress();
      expect([progress.data.name, progress.data.xp, progress.data.completed]).toEqual(["Léa", 340, 7]);
      expect(progress.data.records[d] ?? []).toEqual([]);
      // The course cards of the menu read the archive the game writes.
      progress.data.name = "Léo";
      progress.save();
      expect(JSON.parse(map.get(storage.RECORD_KEYS[d])!).name).toBe("Léo");
    });
});
