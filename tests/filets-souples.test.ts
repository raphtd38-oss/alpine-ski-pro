import { beforeAll, describe, expect, it } from "vitest";
import * as pc from "playcanvas";
import { TOTAL_MASS } from "../src/game/athlete/dynamics";
import { EQUIPMENT, courseEdgeDistance, courseNet, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { slideVelocity } from "../src/game/crash-slide";
import { FUNNEL_M } from "../src/game/finish-compound";
import { turningPole } from "../src/game/gate-geometry";
import { FIXED_DT, initialState, stepPhysics } from "../src/game/physics";
import { BAY, FLOWN, holdInNets, NET_LANE, NET_STEP, NET_TANGLE, netAround, netRows, pushNet, restingNet, type NetRow, type PushedNet } from "../src/game/soft-net";
import type { Course, Discipline, SkierState } from "../src/game/types";
import { floodlightPlaces } from "../src/render/cortina-atmosphere";
import { plantForest } from "../src/render/forest/plan";
import { hangRow, LEVELS, NET_TALL, NetCloth } from "../src/render/nets/cloth";
import { wideFor } from "../src/render/nets/shader";
import { SafetyNets } from "../src/render/nets/view";
import { pistePeople } from "../src/render/people/places";
import type { Striking } from "../src/render/racer/striking";
import { loadCourse } from "./drawn-run";
import { nullApp } from "./null-app";

// The nets give way (docs/FILETS_SOUPLES.md): they slow a racer over some metres, pull out their poles, and are drawn
// as they hang, round him, never through him.

const IDS: Discipline[] = ["SL", "GS", "SG", "DH"], G = 9.81, STILL = { steer: 0, tuck: false, brake: false, jump: false };
/** Speed over the snow of the fallen racers of the game as they reach the nets, and their speed into them (km/h): half of them, and one in ten, come faster. */
const ARRIVE: Record<Discipline, readonly (readonly [number, number])[]> = { SL: [[41, 12], [53, 17]], GS: [[42, 23], [58, 38]], SG: [[59, 27], [81, 50]], DH: [[56, 20], [83, 38]] };
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** A racer 1.2 m before a point of a net, on his way into it. */
function before(course: Course, row: NetRow, i: number, kmh: number, angle: number): SkierState {
  const net = courseNet(row.x[i], row.z[i], course), a = angle * Math.PI / 180, v = kmh / 3.6, tx = -row.side * net.nz, tz = row.side * net.nx, back = 1.2 / Math.sin(a);
  const dx = tx * Math.cos(a) + net.nx * Math.sin(a), dz = tz * Math.cos(a) + net.nz * Math.sin(a);
  return { ...initialState(), x: row.x[i] - dx * back, z: row.z[i] - dz * back, vx: dx * v, vz: dz * v, heading: Math.atan2(dx, dz) };
}

for (const id of IDS) describe("nets that give way · " + id, () => {
  let course: Course, rows: NetRow[];
  beforeAll(async () => { course = await loadCourse(id); rows = netRows(course); });

  it("stand in more rows where who falls would run into them faster", () => {
    const long = (out: number) => rows.filter(r => r.out === out).reduce((m, r) => m + r.x.length * NET_STEP, 0);
    expect(rows.slice(0, 2).map(r => r.side)).toEqual([-1, 1]);
    // Slow slalom: one row does. In the speed events a good part of the course has three.
    if (id === "SL") expect(rows).toHaveLength(2); else expect(long(2)).toBeGreaterThan(300);
    if (id === "SG" || id === "DH") expect(long(4)).toBeGreaterThan(.3 * long(0)); else expect(long(4)).toBeLessThan(.1 * long(0));
    // A third row only stands behind a second one.
    for (const r of rows.filter(r => r.out === 4)) for (const z of [r.z[0], r.z[r.z.length >> 1], r.z[r.z.length - 1]]) expect(rows.some(q => q.side === r.side && q.out === 2 && q.z[0] < z + 3 && q.z[q.z.length - 1] > z - 3)).toBe(true);
  });

  it("stand clear of the gates, and nothing hard stands in the lane behind them", () => {
    // Barry's guide: the first row at least 6 m from the turning gate.
    for (const g of course.gates) { const p = turningPole(g); expect(courseEdgeDistance(p.x, p.z, course), `gate ${g.id}`).toBeLessThan(-6); }
    const people = pistePeople(course), clear = (x: number, z: number) => courseEdgeDistance(x, z, course);
    for (const t of plantForest(course, "high", people.map(p => p.place))) expect(clear(t.x, t.z)).toBeGreaterThan(NET_LANE + .3);
    for (const { place } of people) if (place.z < course.length - FUNNEL_M - 50) expect(clear(place.x, place.z)).toBeGreaterThan(NET_LANE + .4);
    for (const p of floodlightPlaces(course)) expect(clear(p.x, p.z)).toBeGreaterThan(NET_LANE + 1);
  });

  it("slow a fallen racer over some metres, and hold him before the end of the lane", () => {
    const out: number[] = [], peak: number[] = [], way: number[] = [], torn: number[] = []; let stopped = 0, falls = 0;
    for (const [kmh, into] of ARRIVE[id]) for (let n = 0; n < 8; n++) {
      const angle = Math.asin(into / kmh) * 180 / Math.PI, row = rows[n % 2], i = Math.floor((.12 + .72 * n / 7) * row.x.length), s = before(course, row, i, kmh, angle), at = [row.x[i], row.z[i]], fast: number[][] = [];
      beginMajorCrash(s, "edge", row.side, .7); falls++;
      let most = -9, g = 0, poles = 0, t = 0;
      for (; t < 16 && (t < 1 || Math.hypot(s.vx, s.vz) > .5); t += FIXED_DT) {
        stepPhysics(s, STILL, EQUIPMENT[id], course, FIXED_DT);
        const edge = courseEdgeDistance(s.x, s.z, course); most = Math.max(most, edge); fast.push([s.vx, s.vz]);
        const was = fast[fast.length - 7]; if (was) g = Math.max(g, Math.hypot(s.vx - was[0], s.vz - was[1]) / 6 / FIXED_DT / G);
        for (const net of s.nets ?? []) poles = Math.max(poles, net.holds.reduce((c, v, k) => c + +((k + net.first) % BAY === 0 && !v), 0));
      }
      if (t < 16) { stopped++; way.push(Math.hypot(s.x - at[0], s.z - at[1])); }
      out.push(most); peak.push(g); torn.push(poles);
      expect(most, `${row.z[i].toFixed(0)} m, ${kmh} km/h`).toBeLessThan(NET_LANE + .01);
    }
    // The old net stopped him within a hand's breadth.
    expect(middle(out)).toBeGreaterThan(.8); expect(middle(out)).toBeLessThan(6.5);
    expect(middle(way)).toBeGreaterThan(3); expect(middle(way)).toBeLessThan(18);
    expect(middle(peak)).toBeLessThan(5); expect(peak.filter(g => g > 12).length).toBeLessThanOrEqual(2);
    expect(middle(torn)).toBeGreaterThan(2); expect(stopped).toBeGreaterThanOrEqual(falls - 2);
  });

  it("give a racer back to the piste who only brushes them on his skis", () => {
    let stood = 0; const tries = 8;
    for (let n = 0; n < tries; n++) {
      const row = rows[n % 2], i = Math.floor((.12 + .72 * n / 7) * row.x.length), s = before(course, row, i, 45, 9), was = Math.hypot(s.vx, s.vz); let most = -9;
      for (let t = 0; t < 1.5 && !s.crashCause; t += FIXED_DT) { stepPhysics(s, STILL, EQUIPMENT[id], course, FIXED_DT); most = Math.max(most, courseEdgeDistance(s.x, s.z, course)); }
      if (s.crashCause) continue;
      stood++; expect(most).toBeLessThan(NET_TANGLE); expect(Math.hypot(s.vx, s.vz)).toBeLessThan(was + 8);
    }
    expect(stood).toBeGreaterThanOrEqual(tries - 2);
  });

  it("do not hold who comes to stand behind them over their top", () => {
    const row = rows[0], i = row.x.length >> 1, net = courseNet(row.x[i], row.z[i], course), nets: PushedNet[] = [], p = { x: row.x[i] + net.nx * (FLOWN + .3), z: row.z[i] + net.nz * (FLOWN + .3), vx: 3 * net.nx, vz: 3 * net.nz, r: .45 };
    expect(holdInNets(nets, p, TOTAL_MASS, { ...course, id } as Course, FIXED_DT)).toBe(0);
  });
});

describe("one straight net", () => {
  const n = 700, middleAt = 300, slope = .3, ground = (_x: number, z: number) => -slope * z;
  const straight = (out = 0): NetRow => ({ side: 1, out, x: new Float64Array(n).fill(out), z: Float64Array.from({ length: n }, (_, i) => (i - middleAt) * NET_STEP), long: new Float64Array(n).fill(NET_STEP * 1.06) });

  it("stays as it hangs when nobody touches it", () => {
    const row = straight(), net = restingNet(row, 0, 180, 420);
    for (let k = 0; k < 240; k++) expect(pushNet(net, row, { x: -5, z: 0, vx: 0, vz: 0, r: .45 }, TOTAL_MASS, FIXED_DT)).toBe(0);
    expect(Math.max(...net.x.map(Math.abs))).toBeLessThan(1e-6); expect(net.holds.reduce((a, b) => a + b, 0)).toBe(61);
  });

  it("takes speed from who runs into it, gives him none", () => {
    for (const [kmh, angle] of [[30, 20], [60, 45], [100, 30], [90, 90]]) {
      const row = straight(), net = restingNet(row, 0, 100, 640), a = angle * Math.PI / 180, p = { x: -.5, z: 0, vx: kmh / 3.6 * Math.sin(a), vz: kmh / 3.6 * Math.cos(a), r: .45 }; let last = Math.hypot(p.vx, p.vz), gained = 0, most = -9;
      for (let k = 0; k < 480; k++) { most = Math.max(most, p.x); p.x += p.vx * FIXED_DT; p.z += p.vz * FIXED_DT; pushNet(net, row, p, TOTAL_MASS, FIXED_DT); const v = Math.hypot(p.vx, p.vz); gained = Math.max(gained, v - last); last = v; }
      expect(gained, `${kmh} km/h, ${angle} degrees`).toBeLessThan(.6); expect(last).toBeLessThan(.45 * kmh / 3.6); expect(most).toBeGreaterThan(.3);
    }
  });

  it("hangs round him in the picture: never through him, never under the snow, its poles as long as they are", () => {
    for (const [kmh, angle] of [[60, 30], [40, 80], [100, 30]]) {
      const name = `${kmh} km/h, ${angle} degrees`, row = straight(), cloth = new NetCloth(hangRow(row, 0, ground)), a = angle * Math.PI / 180, s = { x: -1.5, z: 0, vx: kmh / 3.6 * Math.sin(a), vz: kmh / 3.6 * Math.cos(a), r: .45 }; let chain = netAround(undefined, row, 0, s.x, s.z);
      // He lies along his way: legs, hips, chest and head.
      const parts = [[-.95, -.45], [-.45, 0], [0, .5], [.55, .7]], radii = Float64Array.from([.06, .06, .09, .1, .125, .125, .12, .12]);
      const limbs = () => Float64Array.from(parts.flatMap(([b, c]) => [s.x + b * .5, .2, s.z + b * .86, s.x + c * .5, .2, s.z + c * .86]));
      let was = limbs(), here: [number, number] = [s.x, s.z], through = 0, low = 1, seen = 0; const deep: number[] = [];
      for (let k = 0; k < 8 * 60; k++) {
        for (let q = 0; q < 2; q++) { const v = slideVelocity(s.vx, s.vz, 0, -slope, .5, 0, 0, FIXED_DT); s.vx = v.vx; s.vz = v.vz; s.x += FIXED_DT * s.vx; s.z += FIXED_DT * s.vz; if (s.x + s.r > -.3) pushNet(chain = netAround(chain, row, 0, s.x, s.z), row, s, TOTAL_MASS, FIXED_DT); }
        const now = limbs(); if (cloth.moves || k < 60) cloth.step(1 / 60, { from: was, to: now, radii, was: here, at: [s.x, s.z] }); was = now; here = [s.x, s.z]; through = 0;
        for (let c = Math.max(1, cloth.from); c <= Math.min(n - 2, cloth.to); c++) for (let j = 0; j < LEVELS; j++) {
          const q = (c * LEVELS + j) * 3, x = cloth.p[q], y = cloth.p[q + 1], z = cloth.p[q + 2]; low = Math.min(low, y); seen++;
          for (let m = 0; m < parts.length; m++) {
            const o = m * 6, dx = now[o + 3] - now[o], dz = now[o + 5] - now[o + 2], t = Math.max(0, Math.min(1, ((x - now[o]) * dx + (z - now[o + 2]) * dz) / (dx * dx + dz * dz)));
            through = Math.max(through, radii[m * 2] + (radii[m * 2 + 1] - radii[m * 2]) * t - Math.hypot(x - now[o] - dx * t, y - .2, z - now[o + 2] - dz * t));
          }
        }
        deep.push(through);
      }
      // Its points are half a metre apart, and its poles stiff: one of them may cut into his side for a picture or two.
      expect(seen, name).toBeGreaterThan(1000); expect(Math.max(...deep), name).toBeLessThan(.16); expect(deep.filter(d => d > .05).length, name).toBeLessThan(deep.length * (kmh < 90 ? .03 : .13)); expect(low, name).toBeGreaterThan(-.001);
      let out = 0;
      for (let c = Math.ceil(cloth.from / BAY) * BAY; c <= cloth.to; c += BAY) {
        let long = 0; for (let j = 1; j < LEVELS; j++) { const q = (c * LEVELS + j) * 3; long += Math.hypot(cloth.p[q] - cloth.p[q - 3], cloth.p[q + 1] - cloth.p[q - 2], cloth.p[q + 2] - cloth.p[q - 1]); }
        expect(Math.abs(long - NET_TALL), `${name}: pole ${c}`).toBeLessThan(.12); if (!cloth.holds(c)) out++;
      }
      // The same poles are out of the snow as in the physics, and once he lies still the picture does too.
      expect(Math.abs(out - chain.holds.reduce((m, v, k) => m + +((k + chain.first) % BAY === 0 && !v), 0)), name).toBeLessThanOrEqual(2); expect(cloth.moves, name).toBe(false);
    }
  });

  it("shows its strands wider the more it is seen along", () => {
    const [up, along] = wideFor([1, 0, 0], [0, 0, 1], [0, 1, 0]); expect(up).toBeCloseTo(1, 6); expect(along).toBeCloseTo(1, 6);
    // From 60 degrees aside the strands that stand up hide twice as much, those that lie along the net no more.
    const [aside, same] = wideFor([Math.cos(Math.PI / 3), 0, Math.sin(Math.PI / 3)], [0, 0, 1], [0, 1, 0]); expect(aside).toBeCloseTo(2, 6); expect(same).toBeCloseTo(1, 6);
  });
});

describe("the nets of the game", () => {
  it("are cut and drawn anew where a racer runs into them, and hung up again for the next run", async () => {
    const course = await loadCourse("SG"), app = nullApp(), eye = new pc.Entity("Eye"), material = () => new pc.StandardMaterial(), row = netRows(course)[1], i = row.x.length >> 1, net = courseNet(row.x[i], row.z[i], course);
    const nets = new SafetyNets(app, app.root, course, "high", [.5, .55, .67], { netting: material(), shade: material(), pole: material() }), size = 6, order = () => nets.entity.render!.meshInstances.map(m => { const b = m.mesh!.indexBuffer[0]; return b ? [...new Uint16Array(b.lock() as ArrayBuffer).subarray(0, 4000)].reduce((a, v) => (a * 31 + v) >>> 0, 7) : 0; });
    const hung = order(), still = hung.length - 4, body = { names: ["trunk"], radii: Float64Array.from([.13, .13]), from: new Float64Array(size), to: new Float64Array(size), time: 1 / 60, elsewhere: true } as unknown as Striking;
    const at = (out: number) => { const x = row.x[i] + net.nx * out, z = row.z[i] + net.nz * out, y = terrainHeight(x, z, course) + .2; body.from.set(body.to); body.to.set([x - .4 * net.nz, y, z + .4 * net.nx, x + .4 * net.nz, y, z - .4 * net.nx]); return { x, z, height: 0 }; };
    nets.update(1 / 60, at(-6), body, eye); body.from.set(body.to); (body as { elsewhere: boolean }).elsewhere = false; expect(nets.state).toHaveLength(0);
    for (let k = 0; k < 90; k++) nets.update(1 / 60, at(-6 + .1 * k), body, eye);
    expect(nets.state.length).toBeGreaterThan(0); expect(nets.state[0].out).toBeGreaterThan(0); expect(order()).not.toEqual(hung);
    // What is drawn anew is known to be where it is, or it would vanish from some views.
    const moved = nets.entity.render!.meshInstances.slice(still, -1).filter(m => m.visible); expect(moved.length).toBeGreaterThan(1);
    for (const m of moved) { const { center, halfExtents } = m.aabb; expect(Math.hypot(center.x - row.x[i], center.z - row.z[i])).toBeLessThan(40); expect(halfExtents.length()).toBeLessThan(80); }
    // Another run: he stands far away at once.
    (body as { elsewhere: boolean }).elsewhere = true; nets.update(1 / 60, at(-9), body, eye); expect(nets.state).toHaveLength(0);
    const after = order(); expect(after.slice(0, still)).toEqual(hung.slice(0, still));
    // Opened in the middle of a fall, the replay finds the net pushed in.
    nets.update(1 / 60, at(3), body, eye); expect(nets.state.some(s => s.to >= 0)).toBe(true);
    nets.destroy(); app.destroy();
  }, 60000);
});
