import { describe, expect, it } from "vitest";
import { EQUIPMENT, courseCenterX, gradient, terrainHeight } from "../src/game/course";
import { followSnow, slideVelocity, type SlidingBody } from "../src/game/crash-slide";
import { beginMajorCrash } from "../src/game/crash";
import { safetyNet } from "../src/game/finish-compound";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { NET_BODY, NET_LANE, holdInNets, netGive, netRows, type PushedNet } from "../src/game/soft-net";
import type { Discipline, SkierState } from "../src/game/types";
import { Body, stageOf } from "../src/render/racer/body";
import { frameOf, loadCourse } from "./drawn-run";

/* A fallen racer on ground that is not flat (docs/FILETS_SOUPLES.md): a bank turns his speed, a wall stops him, a
 * crest throws him, and his body as drawn flies as the physics says. */

const DT = FIXED_DT, G = 9.81, none = { steer: 0, tuck: false, brake: false, jump: false };
/** Snow seen from the side: its height along z. */
const profile = (h: (z: number) => number) => ({ height: (_x: number, z: number) => h(z), slope: (_x: number, z: number) => [0, (h(z + 1e-4) - h(z - 1e-4)) / 2e-4] as const });
type Snow = ReturnType<typeof profile>;
const body = (vz: number, z = 0): SlidingBody => ({ x: 0, z, vx: 0, vz, height: 0, verticalSpeed: 0 });
/** One step without friction, or with that of the suit. */
function step(s: SlidingBody, snow: Snow, rubs = false) {
  const ground = snow.height(s.x, s.z), [gx, gz] = snow.slope(s.x, s.z);
  if (s.height <= 0) { const v = rubs ? slideVelocity(s.vx, s.vz, gx, gz, 0, 0, 0, DT) : { vx: s.vx - gx * G / (1 + gx * gx + gz * gz) * DT, vz: s.vz - gz * G / (1 + gx * gx + gz * gz) * DT }; s.vx = v.vx; s.vz = v.vz; }
  const up = s.height > 0 ? s.verticalSpeed : gx * s.vx + gz * s.vz;
  s.x += s.vx * DT; s.z += s.vz * DT;
  return followSnow(s, ground, up, snow, rubs ? .38 : 0, DT);
}
const speed = (s: SlidingBody, snow: Snow) => { const [gx, gz] = snow.slope(s.x, s.z); return Math.hypot(s.vx, s.vz, s.height > 0 ? s.verticalSpeed : gx * s.vx + gz * s.vz); };
const energy = (s: SlidingBody, snow: Snow) => .5 * speed(s, snow) ** 2 + G * (snow.height(s.x, s.z) + s.height);

describe("a sliding body on ground that is not flat", () => {
  it("goes on as before on an even slope", () => {
    const snow = profile(z => -.3 * z), s = body(20);
    let v = { vx: 0, vz: 20 };
    for (let i = 0; i < 240; i++) { v = slideVelocity(v.vx, v.vz, 0, -.3, 0, 0, 0, DT); step(s, snow, true); }
    expect(s.height).toBe(0);
    expect(s.vz).toBeCloseTo(v.vz, 6);
  });
  it("turns up a rounded bank, and pays for the climb", () => {
    // Level, then an arc of 12 m of radius up to 40 degrees, then straight on.
    const R = 12, turn = 40 * Math.PI / 180, top = R * Math.sin(turn);
    const snow = profile(z => z < 0 ? 0 : z < top ? R - Math.sqrt(R * R - z * z) : R * (1 - Math.cos(turn)) + (z - top) * Math.tan(turn)), s = body(18, -1), before = energy(s, snow);
    while (s.z < top + 1) { step(s, snow); expect(s.height).toBeLessThan(.005); }
    expect(energy(s, snow) / before).toBeGreaterThan(.98); expect(energy(s, snow) / before).toBeLessThan(1.001);
    // His speed over the map falls by the cosine of the bank.
    expect(s.vz / speed(s, snow)).toBeCloseTo(Math.cos(turn), 2);
  });
  it("is stopped by a wall and never climbs it", () => {
    const wall = profile(z => 6 * Math.max(0, z)), s = body(15, -3), before = energy(s, wall); let hit = 0, high = 0;
    for (let i = 0; i < 360; i++) { hit = Math.max(hit, step(s, wall, true)); high = Math.max(high, wall.height(0, s.z) + s.height); expect(energy(s, wall)).toBeLessThan(before + 1e-6); }
    expect(hit).toBeGreaterThan(12); expect(high).toBeLessThan(1); expect(Math.abs(s.vz)).toBeLessThan(.5);
  });
  it("leaves the snow behind a sharp crest and lands where a thrown body lands", () => {
    const slope = Math.tan(30 * Math.PI / 180), snow = profile(z => -slope * Math.max(0, z)), s = body(20, -.5); let from = NaN, met = 0;
    while (!(met > 0 && s.z > 5)) { const flew = s.height > 0; met = step(s, snow); if (!flew && s.height > 0 && s.z < 1) from = s.z; if (!flew) met = 0; }
    const far = 2 * 20 * 20 * slope / G;
    expect(from).toBeLessThan(.3); expect(s.z).toBeGreaterThan(far - 1); expect(s.z).toBeLessThan(far + 1);
    // Square to the slope he comes down with v sin 30.
    expect(met).toBeCloseTo(20 * Math.sin(30 * Math.PI / 180), 0);
  });
});

describe("the ground behind the nets", () => {
  it("leaves less room where rock or a ditch lies there", async () => {
    const least: Record<string, number> = {};
    for (const id of ["SL", "GS", "SG", "DH"] as const) {
      const c = await loadCourse(id); least[id] = NET_LANE;
      for (const side of [-1, 1]) for (let z = 1; z < c.length - 90; z++) {
        const give = netGive(z, c, side); least[id] = Math.min(least[id], give);
        expect(give).toBeLessThanOrEqual(NET_LANE + 1e-9); expect(give).toBeGreaterThanOrEqual(2 - 1e-6); expect(Math.abs(give - netGive(z - 1, c, side))).toBeLessThan(.31);
      }
    }
    // The start of the super-G lies between two rock faces, that of the downhill beside a ditch.
    expect(least.SL).toBeCloseTo(NET_LANE, 6); expect(least.GS).toBeCloseTo(NET_LANE, 6); expect(least.SG).toBeLessThan(2.1); expect(least.DH).toBeLessThan(2.1);
  });
  it("holds who is caught in it when a crest throws him higher than it stands", async () => {
    const c = await loadCourse("SG"), [row] = netRows(c), i = 1600, dx = row.x[i + 2] - row.x[i - 2], dz = row.z[i + 2] - row.z[i - 2], l = Math.hypot(dx, dz), nx = row.side * dz / l, nz = -row.side * dx / l;
    const thrown = (out: number) => { const nets: PushedNet[] = [], p = { x: row.x[i] + nx * out, z: row.z[i] + nz * out, vx: 8 * nx, vz: 8 * nz, r: NET_BODY }; return { nets, p, fly: (flies: boolean) => { p.x += p.vx * DT; p.z += p.vz * DT; return holdInNets(nets, p, 88, c, DT, flies); } }; };
    // Over it before he touched it: he passes. Into it, then up: it goes with him and slows him on.
    const over = thrown(-.5); for (let t = 0; t < .3; t += DT) expect(over.fly(true)).toBe(0);
    expect(over.nets).toHaveLength(0);
    const caught = thrown(-.5); for (let t = 0; t < .15; t += DT) caught.fly(false);
    const before = Math.hypot(caught.p.vx, caught.p.vz); let push = 0; for (let t = 0; t < .3; t += DT) push += caught.fly(true);
    expect(push).toBeGreaterThan(0); expect(Math.hypot(caught.p.vx, caught.p.vz)).toBeLessThan(.85 * before);
  });
  it("never lets a fallen racer onto the rock beside the start of the super-G", async () => {
    const c = await loadCourse("SG");
    for (const z of [30, 50, 70, 90, 110]) for (const angle of [.5, 1.1]) {
      const x = courseCenterX(z, c), heading = Math.atan2(courseCenterX(z + 5, c) - x, 5) - angle;
      const s: SkierState = { ...initialState(), x, z, heading, vx: 20 * Math.sin(heading), vz: 20 * Math.cos(heading) };
      beginMajorCrash(s, "edge", -1, .8);
      for (let t = 0; t < 10; t += DT) {
        const y = terrainHeight(s.x, s.z, c); stepPhysics(s, none, EQUIPMENT.SG, c, DT);
        const net = safetyNet(s.x, s.z, c); expect(net.edge).toBeLessThan(netGive(s.z, c, net.side) + .02);
        expect(terrainHeight(s.x, s.z, c) - y, `z ${s.z.toFixed(1)}`).toBeLessThan(.25);
        if (net.edge > .5) expect(Math.hypot(...gradient(s.x, s.z, c))).toBeLessThan(3);
      }
      // Whom the nets have caught lies still.
      if (safetyNet(s.x, s.z, c).edge > 0) expect(Math.hypot(s.vx, s.vz)).toBeLessThan(1);
    }
  });
});

describe("the racer as drawn, thrown by a crest", () => {
  /** Follows the drawn body of a fall: how far a joint goes in 1/60 s seen from the pelvis, and how far his hips
   * are from the way of the physics while that flies. */
  function follow(id: Discipline, s: SkierState, c: Awaited<ReturnType<typeof loadCourse>>, seconds: number) {
    const drawn = new Body(EQUIPMENT[id]), jumps: number[] = []; let last: number[][] | undefined, high = 0, off = 0, above = 0;
    for (let tick = 0; tick < seconds * 120; tick++) {
      stepPhysics(s, none, EQUIPMENT[id], c, DT); if (tick % 2) continue;
      const f = structuredClone(frameOf(s, tick * DT)), stage = stageOf(f, c), figure = drawn.pose(f, c, 2 * DT, stage), hips = stage.toWorld(figure.pelvis.at);
      const now = [...figure.arms.flatMap(a => [a.elbow, a.wrist]), ...figure.legs.flatMap(l => [l.knee, l.ankle])].map(p => stage.toWorld(p).map((v, k) => v - hips[k]));
      if (last) jumps.push(...now.map((p, i) => Math.hypot(...p.map((v, k) => v - last![i][k]))));
      const over = hips[1] - terrainHeight(s.x, s.z, c) - s.height;
      if (s.height > .3) { high = Math.max(high, s.height); off = Math.max(off, Math.abs(over - above)); } else above = over;
      last = now;
    }
    return { jump: Math.max(...jumps), high, off };
  }
  it("flies with the physics, and no limb is thrown about", async () => {
    // Beside the start of the downhill, over the crest of a ditch: his arm went .28 m in one picture.
    const dh = await loadCourse("DH"), x = courseCenterX(20, dh), heading = Math.atan2(courseCenterX(40, dh) - x, 20);
    const s: SkierState = { ...initialState(), x, z: 20, heading, vx: 15 * Math.sin(heading), vz: 15 * Math.cos(heading) };
    for (let i = 0; i < 240; i++) stepPhysics(s, none, EQUIPMENT.DH, dh, DT);
    s.vx += 18 * Math.cos(s.heading); s.vz -= 18 * Math.sin(s.heading); beginMajorCrash(s, "edge", 1, .85);
    const fall = follow("DH", s, dh, 5);
    expect(fall.jump).toBeLessThan(.2);
    // On the super-G, sliding at some 90 km/h over the crest at 775 m.
    const sg = await loadCourse("SG"), at = 720, x1 = courseCenterX(at, sg), way = Math.atan2(courseCenterX(at + 30, sg) - x1, 30);
    const t: SkierState = { ...initialState(), x: x1, z: at, heading: way, vx: 27 * Math.sin(way), vz: 27 * Math.cos(way) };
    beginMajorCrash(t, "edge", 1, .85);
    const flight = follow("SG", t, sg, 5);
    expect(flight.high).toBeGreaterThan(.5); expect(flight.off).toBeLessThan(.6); expect(flight.jump).toBeLessThan(.2);
  });
});
