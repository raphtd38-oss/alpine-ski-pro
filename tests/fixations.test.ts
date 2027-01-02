import { describe, expect, it } from "vitest";
import { EQUIPMENT, terrainHeight } from "../src/game/course";
import { beginMajorCrash } from "../src/game/crash";
import { safetyNet } from "../src/game/finish-compound";
import { FIXED_DT, stepPhysics } from "../src/game/physics";
import type { Frame, SkierState } from "../src/game/types";
import { RacerAudit } from "../src/render/racer/audit";
import { BRAKE_TIPS, holdOf, letsGo, piecesOf } from "../src/render/racer/binding";
import { Body, stageOf } from "../src/render/racer/body";
import { Fall } from "../src/render/racer/fall";
import type { Solid } from "../src/render/racer/solid";
import type { Figure } from "../src/render/racer/figure";
import { drawnRun, frameOf, loadCourse } from "./drawn-run";

/* Race bindings (docs/FIXATIONS.md): they hold the boot on its ski up to a
 * torque, then let it go, and the ski goes on without the racer. */
const IDS = ["SL", "GS", "SG", "DH"] as const, STEP = 2 * FIXED_DT, NONE = { steer: 0, tuck: false, brake: false, jump: false };
type Id = typeof IDS[number]; type Cause = "edge" | "pole" | "landing";
type Track = Awaited<ReturnType<typeof loadCourse>>;
const size = (v: readonly number[]) => Math.hypot(...v);

/** A run of the best racer, and the moments of it from which he may fall. */
async function raceOf(id: Id) {
  const course = await loadCourse(id), frames: Frame[] = [], moments: { state: SkierState; at: number }[] = []; let n = 0;
  drawnRun(id, (f, _c, _dt, s) => { frames.push(structuredClone(f)); if (n++ % 15 === 0) moments.push({ state: structuredClone(s), at: frames.length }); }, { stride: 2 });
  return { course, frames, moments };
}
type Race = Awaited<ReturnType<typeof raceOf>>;
/** Falls at one of these moments, and shows every drawing of it for `long` s.
 * Gives the body back, with the frames it was drawn from. */
function fall(id: Id, { course, frames }: Race, { state: from, at }: Race["moments"][number], cause: Cause, side: number, long: number, see: (f: Figure, t: number, stage: ReturnType<typeof stageOf>) => void, severity?: number) {
  const ski = EQUIPMENT[id], state = structuredClone(from), body = new Body(ski), speed = size([state.vx, state.vz]), drawn: Frame[] = [];
  for (const f of frames.slice(at - 20, at)) body.pose(f, course, STEP);
  beginMajorCrash(state, cause, side, severity ?? (cause === "edge" ? .7 : cause === "pole" ? Math.max(.5, speed / 38) : .85));
  for (let k = 1; k <= long / STEP; k++) {
    for (let j = 0; j < 2; j++) stepPhysics(state, NONE, ski, course, FIXED_DT);
    const f = structuredClone(frameOf(state, frames[at - 1].t + k * STEP)), stage = stageOf(f, course); drawn.push(f);
    see(body.pose(f, course, STEP, stage), k * STEP, stage);
  }
  return { body, drawn };
}
const over = ([x, y, z]: readonly number[], course: Track) => y - terrainHeight(x, z, course);

describe("fixations de course", () => {
  it("cèdent à leur réglage, en torsion et vers l'avant, jamais vers l'arrière", () => {
    const torque = IDS.map(id => { const { stiff, opens } = holdOf(EQUIPMENT[id]); return { twist: stiff[1] * opens.twist, lean: stiff[0] * opens.lean }; });
    // 14 to 24 or 20 to 30 on the scale of the standard, the highest in downhill.
    for (const { twist, lean } of torque) { expect(twist).toBeGreaterThanOrEqual(140); expect(twist).toBeLessThanOrEqual(300); expect(lean / twist).toBeGreaterThan(3); expect(lean / twist).toBeLessThan(4.5); }
    expect(torque.map(t => t.twist)).toEqual([...torque.map(t => t.twist)].sort((a, b) => a - b));
    const { twist, lean } = holdOf(EQUIPMENT.GS).opens;
    for (const s of [-1, 1]) { expect(letsGo([0, s * 1.02 * twist, 0])).toBe(true); expect(letsGo([0, s * .98 * twist, 0])).toBe(false); expect(letsGo([0, 0, s * .2])).toBe(false); }
    expect(letsGo([1.02 * lean, 0, 0])).toBe(true); expect(letsGo([.98 * lean, 0, 0])).toBe(false); expect(letsGo([-4 * lean, 0, 0])).toBe(false);
  });
  it("laissent tomber leur frein sous la semelle", () => {
    const ski = { at: [0, 0, 0] as const, turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const }, shut = piecesOf(ski as never, 0);
    for (const piece of Object.values(shut)) { expect(size(piece.at)).toBeLessThan(1e-9); expect(piece.turn[1][1]).toBeCloseTo(1, 9); }
    for (const [x, y, z] of BRAKE_TIPS) { expect(y).toBeLessThan(-.035); expect(y).toBeGreaterThan(-.08); expect(Math.abs(x)).toBeGreaterThan(.035); expect(z).toBeLessThan(-.1); }
  });
});

const tally = { falls: 0, off: 0 };
describe.each(IDS)("chutes d'une course de %s", id => {
  it("gardent un corps entier ; un ski détaché reste sur la neige et dans les filets", async () => {
    const race = await raceOf(id), { course, frames, moments } = race, ski = EQUIPMENT[id], good = moments.filter(m => m.at > 300 && m.at < frames.length - 60), N = 3;
    for (let q = 0; q < N; q++) for (const cause of ["edge", "pole", "landing"] as const) {
      const moment = good[Math.floor((q + .5) / N * good.length)], audit = new RacerAudit(), name = `${id} ${moment.at}, ${cause}`, off = [0, 0], start = [0, 0], end = [0, 0]; let was: number[][] = [];
      fall(id, race, moment, cause, cause === "edge" ? Math.sign(moment.state.vx) || 1 : q % 2 ? 1 : -1, 4, (f, t, stage) => {
        audit.sample(f, ski, stage.ground, t, [false, false]);
        const now = f.skis.map(s => [...stage.toWorld(s.at)]);
        f.skis.forEach((s, i) => {
          if (!s.open) { expect(off[i], `${name}: a binding shut again`).toBe(0); return; }
          const pace = was.length ? size(now[i].map((v, k) => v - was[i][k])) / STEP : 0;
          if (!off[i]) { off[i] = t; start[i] = pace; } end[i] = pace;
          expect(over(now[i], course), `${name}: a ski under the snow`).toBeGreaterThan(-.01); expect(over(now[i], course), `${name}: a ski in the sky`).toBeLessThan(5);
          expect(safetyNet(now[i][0], now[i][2], course).edge, `${name}: a ski through the net`).toBeLessThan(.12);
        });
        was = now;
      });
      expect(audit.violations.map(v => `${name}: ${v.measure} ${v.detail ?? ""} ${v.value.toFixed(3)}`)).toEqual([]);
      // On its side it glides with its brake in the air, and may keep its speed for a while.
      off.forEach((t, i) => { if (t) expect(end[i], `${name}: a ski that gathers speed (m/s)`).toBeLessThan(start[i] + 4); });
      tally.falls++; if (off.some(Boolean)) tally.off++;
    }
  }, 240_000);
});
it("un ski se détache dans quelques chutes, pas dans toutes", () => {
  expect(tally.falls).toBe(36); expect(tally.off).toBeGreaterThan(0); expect(tally.off).toBeLessThan(12);
});
it("une petite chute ne déchausse pas", async () => {
  for (const id of IDS) {
    const race = await raceOf(id), slow = race.moments.filter(m => m.at > 21 && m.at < 420 && size([m.state.vx, m.state.vz]) < 8), some = [0, .4, .8].map(share => slow[Math.floor(share * slow.length)]);
    for (const moment of some) for (const side of [-1, 1]) fall(id, race, moment, "edge", side, 2.5, (f, t) => { if (f.skis.some(s => s.open)) throw new Error(`${id} ${moment.at} ${side}: a ski off after ${t.toFixed(2)} s`); }, .5);
  }
}, 120_000);
describe("un ski seul sur une pente unie", () => {
  /** Thrown down an even slope (degrees), away from its racer: how far it goes in `long` s, and how it ends. */
  async function thrown(degrees: number, put: (ski: Solid) => void, long: number) {
    const { course, frames } = await raceOf("SL"), body = new Body(EQUIPMENT.SL), f = frames[400], stage = stageOf(f, course), last = { figure: body.pose(f, course, STEP, stage), stage };
    const down = Math.tan(degrees / 57.29578), y0 = terrainHeight(f.x, f.z, course), snow = { height: (_x: number, z: number) => y0 - down * (z - f.z), slope: () => [0, -down] as const };
    const still = { x: f.x, z: f.z, height: 0, vx: 0, vz: 0, side: 1, severity: .7 }, fall = new Fall(last, { ...still, time: 0 }, EQUIPMENT.SL, snow), ski = fall.solids[fall.solids.length - 1];
    const inside = fall as unknown as { went: number[]; count(): void }; fall.loose[1] = 1; inside.went[1] = 12; inside.count();
    ski.c = [f.x + 8, y0 + .12, f.z]; put(ski); const from = ski.c;
    for (let t = STEP; t < long; t += STEP) fall.advance({ ...still, time: t });
    return { speed: size(ski.v), turns: size(ski.w), far: size([ski.c[2] - from[2], ski.c[0] - from[0]]) };
  }
  it("est arrêté par son frein dans l'essai de la norme : 28°, 8 m/s", async () => {
    const c = Math.cos(28 / 57.29578), d = Math.sin(28 / 57.29578);
    const { speed, far } = await thrown(28, ski => { ski.t = [[1, 0, 0], [0, c, d], [0, -d, c]]; ski.v = [0, -8 * d, 8 * c]; ski.w = [0, 0, 0]; }, 9);
    expect(speed).toBeLessThan(.3); expect(far).toBeGreaterThan(2); expect(far).toBeLessThan(40);
  }, 60_000);
  it("est arrêté par la neige s'il dévale en roulant sur lui-même", async () => {
    const { speed, turns, far } = await thrown(22, ski => { ski.t = [[0, 0, -1], [0, 1, 0], [1, 0, 0]]; ski.v = [0, 0, 5]; ski.w = [38, 0, 0]; }, 12);
    expect(speed, "still slides (m/s)").toBeLessThan(.3); expect(turns, "still rolls (rad/s)").toBeLessThan(1); expect(far).toBeLessThan(40);
  }, 60_000);
});
it("au ralenti, les skis repassent aux mêmes places", async () => {
  const race = await raceOf("DH"); let lost = false;
  for (const moment of race.moments.filter(m => m.at > 600)) {
    const live: number[][] = [], places = (f: Figure) => f.skis.flatMap(s => [...s.at, ...s.turn.flat(), s.open]), { body, drawn } = fall("DH", race, moment, "edge", Math.sign(moment.state.vx) || 1, 2.4, f => { live.push(places(f)); lost ||= f.skis.some(s => s.open > 0); });
    if (!lost) continue;
    drawn.forEach((f, k) => { const again = places(body.pose(f, race.course, STEP / 4)); expect(Math.max(...again.map((v, i) => Math.abs(v - live[k][i]))), `frame ${k}`).toBeLessThan(1e-6); });
    break;
  }
  expect(lost).toBe(true);
}, 120_000);
