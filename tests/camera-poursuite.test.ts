import { describe, expect, it } from "vitest";
import { CHASE, CHASE_TUNING, ChaseCamera, Glide, HELMET, helmetView, NEAR_CHASE, type Chased, type ChaseView } from "../src/game/chase-camera";
import { terrainHeight } from "../src/game/course";
import type { Course, Discipline } from "../src/game/types";
import { DEG, judge, lensOf, quantile, sub, type V } from "./camera-judge";
import { loadCourse } from "./drawn-run";

/** Least share of the race during which the next gate and the one after it can
 * be read, and the next one more than six metres before it. Hills hide some of
 * them, most of all in the downhill. So does the racer in slalom, who goes over
 * the foot of each pole and strikes it (docs/PIQUETS.md): he hides it now and
 * then over the last six metres, when his turn round it is under way and the
 * gate after it is in sight. This asked for 93 % when he passed a metre from
 * the poles and touched none. */
const READ: Record<Discipline, readonly [number, number]> = { SL: [.74, .97], GS: [.97, .9], SG: [.965, .78], DH: [.86, .57] };
for (const id of ["SL", "GS", "SG", "DH"] as Discipline[]) describe("the chase camera · " + id, () => {
  it("films a whole race of a keyboard player", async () => {
    await loadCourse(id); const p = judge(id, "keyboard");
    // He stays in the lower middle of the picture, whole and as large.
    expect(Math.max(...p.x.map(Math.abs))).toBeLessThan(.6);
    expect(quantile(p.feet, .02)).toBeGreaterThan(-.85); expect(quantile(p.head, .98)).toBeLessThan(.12);
    expect(p.tails.filter(y => y < -1).length / p.tails.length).toBeLessThan(.005);
    expect(quantile(p.tall, .5)).toBeGreaterThan(.17); expect(quantile(p.tall, .5)).toBeLessThan(.32);
    // He can read the next two gates.
    expect(p.next).toBeGreaterThan(READ[id][0]); expect(p.second).toBeGreaterThan(READ[id][1]); if (id === "SL") expect(p.early).toBeGreaterThan(.98);
    // The picture turns slowly, without jerks, and leans a little.
    expect(quantile(p.turn, .99)).toBeLessThan(33); expect(quantile(p.jerk, .99)).toBeLessThan(60); expect(Math.max(...p.roll)).toBeLessThan(9);
    // It flies over the snow and never in it.
    expect(Math.min(...p.above)).toBeGreaterThan(CHASE_TUNING.clear - .001);
  }, 120000);
});

describe("the chase camera", () => {
  const still = (course: Course, z: number, more: Partial<Chased> = {}): Chased => ({ t: 0, x: 0, z, vx: 0, vz: 20, heading: 0, height: 0, shift: 0, lean: 0, tuck: 0, rattle: 0, shock: 0, ...more, ...(more.x === undefined ? { x: course.gates[4].x } : {}) });
  /** Runs a made-up way in front of a camera, `hz` pictures a second. */
  const along = (course: Course, hz: number, seconds: number, way: (t: number) => Partial<Chased>, camera = new ChaseCamera(course)) => {
    let v!: ChaseView; const views: ChaseView[] = [];
    for (let k = 0; k <= Math.round(seconds * hz); k++) { v = camera.update(still(course, course.gates[4].z + 20 * k / hz, { t: k / hz, ...way(k / hz) }), k ? 1 / hz : 0); views.push(v); }
    return views;
  };
  it("shows the same picture at 30, 60 and 144 frames a second", async () => {
    const course = await loadCourse("GS"), x0 = course.gates[4].x, way = (t: number) => ({ x: x0 + 2.5 * Math.sin(2 * t), vx: 5 * Math.cos(2 * t), heading: .25 * Math.cos(2 * t), lean: -.8 * Math.sin(2 * t), shift: -.4 * Math.sin(2 * t) });
    const [a, b, c] = [30, 60, 144].map(hz => along(course, hz, 3, way).at(-1)!);
    for (const v of [a, c]) { expect(Math.hypot(...sub(v.eye, b.eye))).toBeLessThan(.06); expect(Math.abs(v.around - b.around) * DEG).toBeLessThan(.3); expect(Math.abs(v.roll - b.roll) * DEG).toBeLessThan(.3); }
  });
  it("goes with a racer who leaves the course, but not with each of his turns", async () => {
    const course = await loadCourse("GS"), x0 = course.gates[4].x, off = (angle: number) => along(course, 60, 3, t => ({ x: x0 + 20 * Math.sin(angle) * t, z: course.gates[4].z + 20 * Math.cos(angle) * t, vx: 20 * Math.sin(angle), vz: 20 * Math.cos(angle), heading: angle })).at(-1)!.around;
    const straight = off(0), turning = off(.4), lost = off(1.5);
    expect(Math.abs(turning - straight)).toBeLessThan(.6 * .4); expect(Math.abs(lost - 1.5)).toBeLessThan(.25);
  });
  it("cuts to a racer who is suddenly elsewhere", async () => {
    const course = await loadCourse("SG"), camera = new ChaseCamera(course); along(course, 60, 1, () => ({}), camera);
    const far = still(course, course.gates[12].z, { x: course.gates[12].x, t: 9 }), v = camera.update(far, 1 / 60), fresh = new ChaseCamera(course).update(far, 0);
    expect(Math.hypot(...sub(v.eye, fresh.eye))).toBeLessThan(.02);
  });
  it("nods once when he lands and is still again after half a second", async () => {
    const course = await loadCourse("SG"), look = (shock: (t: number) => number) => along(course, 120, 2, t => ({ shock: shock(t) })).map(v => Math.asin((v.look[1] - v.eye[1]) / 10) * DEG);
    const calm = look(() => 0), hit = look(t => t < .5 ? 0 : Math.max(0, .8 - 3.4 * (t - .5))), off = hit.map((p, i) => p - calm[i]);
    expect(Math.min(...off)).toBeLessThan(-.4); expect(Math.min(...off)).toBeGreaterThan(-2); expect(Math.max(...off.slice(120).map(Math.abs))).toBeLessThan(.15); expect(Math.max(...off.slice(0, 59).map(Math.abs))).toBeLessThan(1e-9);
  });
  it("opens its lens with speed, half as much and without shaking for a calm game", async () => {
    const course = await loadCourse("SG"), at = (speed: number, calm: boolean) => new ChaseCamera(course, CHASE.SG, calm).update(still(course, course.gates[4].z, { vz: speed, rattle: 1, lean: .8 }), 1 / 60);
    expect(at(30, false).fov - at(0, false).fov).toBeGreaterThan(9); expect(at(30, true).fov - at(0, true).fov).toBeCloseTo((at(30, false).fov - at(0, false).fov) / 2, 6);
    expect(at(30, true).roll).toBe(0); expect(Math.abs(at(30, false).roll) * DEG).toBeLessThan(.5);
  });
  it("comes nearer in its second view, and goes into the helmet in the third", async () => {
    const course = await loadCourse("SG"), f = still(course, course.gates[4].z, { lean: .8 }), far = new ChaseCamera(course).update(f, 0), near = new ChaseCamera(course, NEAR_CHASE.SG).update(f, 0), feet: V = [f.x, terrainHeight(f.x, f.z, course), f.z];
    expect(Math.hypot(...sub(near.eye, feet))).toBeLessThan(.85 * Math.hypot(...sub(far.eye, feet)));
    const head: V = [f.x, feet[1] + 1.4, f.z], eyes = helmetView(head, far, .8, 25); expect(Math.hypot(...sub(eyes.eye, head))).toBeLessThan(.2); expect(eyes.roll).toBeCloseTo(.8 * HELMET.level, 6);
    // From there he sees the tips of his skis at the lower edge and the horizon.
    const see = lensOf({ ...eyes, roll: 0 }); expect(see([f.x + 1.2 * Math.sin(far.around), feet[1] + 1.2 * Math.tan(far.slope), f.z + 1.2 * Math.cos(far.around)]).y).toBeGreaterThan(-1.05); expect(see([f.x + 900 * Math.sin(far.around), feet[1] + 1.4, f.z + 900 * Math.cos(far.around)]).y).toBeLessThan(1);
  });
});
it("glides to a target without passing it, and follows a steady one from as far at any pace", () => {
  const g = new Glide(0); let top = 0; for (let k = 0; k < 200; k++) top = Math.max(top, g.to(1, 6, 1 / 60)); expect(top).toBeLessThan(1.0001); expect(g.at).toBeCloseTo(1, 4);
  const lag = (hz: number) => { const f = new Glide(0); for (let k = 1; k <= 4 * hz; k++) f.to(3 * k / hz, 6, 1 / hz); return 12 - f.at; };
  expect(lag(20)).toBeCloseTo(1, 4); expect(lag(144)).toBeCloseTo(1, 4);
});
