// Where the operators of the television stand (docs/TELEVISION.md):
//   node scripts/tv/plan.mjs [SL] [GS] [SG] [DH]      writes src/game/tv-places.json
//   SHOW=1 node scripts/tv/plan.mjs SL                only prints the shots
//
// The racer of the game skis the course. Every 12 m, on both sides, behind the lane of the nets, at three heights, a lens looks at him ten times a
// second: does it see him, from how far, from which side, how fast does it turn? Then the best row of shots is looked for, from the start to the line:
// each picture as good as it can be, and cuts as a director makes them.
import { createServer } from "vite";
import { readFileSync, writeFileSync } from "node:fs";

const PLACES = "src/game/tv-places.json", ids = process.argv.slice(2), root = process.cwd();
const vite = await createServer({ root, configFile: false, appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const load = path => vite.ssrLoadModule(path);
const { loadCourse, drawnRun } = await load("/tests/drawn-run.ts"), { Sight } = await load("/tests/tv-sight.ts");
const { courseCenterX, courseEdgeDistance, courseNetX, courseSite, EQUIPMENT } = await load("/src/game/course.ts");
const { finishCompound } = await load("/src/game/finish-compound.ts"), { stepFinishRunout } = await load("/src/game/finish-runout.ts");

const DEG = 180 / Math.PI, DT = .1;
/** Broken line through [x, y] points. */
const line = (points, x) => { let k = 0; while (k < points.length - 2 && points[k + 1][0] < x) k++; const [[a, p], [b, q]] = [points[k], points[k + 1]]; return p + (q - p) * Math.max(0, Math.min(1, (x - a) / (b - a))); };

/** How good a picture is, from 0 to 1: three quarters in front of him rather than behind him (degrees), */
const FROM = [[0, .8], [25, 1], [60, 1], [90, .8], [120, .5], [150, .3], [180, .25]];
/** from 25 to 110 m, */
const AWAY = [[8, .1], [15, .6], [25, 1], [110, 1], [160, .75], [220, .4], [260, .1]];
/** and without a lens that has to whip round (degrees a second). */
const TURNS = [[35, 1], [60, .8], [90, .45], [140, .15]];
/** What is left of it through the net. */
const NET = .45;
/** Metres behind the nets: past the lane that a fallen racer needs. Above z = 60 nobody is fast yet: nearer there. */
const BEHIND = [10, 13, 17, 22], NEARER = [5, 7];
/** Height of the lens (m): the operator stands on a scaffold of one, two or three storeys. The tallest look over the nets. */
const TALL = [3.25, 5.05, 6.85];
/** Metres between a lens and the nearest pylon or house: the scaffold needs them. */
const ROOM = 2.6;
/** A shot lasts from 3.6 to 11 s, rather under 8. */
const SHORTEST = 3.6, LONGEST = 11, LONG = 8;
/** What a cut costs, and a second without a full sight of him (seconds of a perfect picture). Two pictures taken from almost the same side look like a
 * mistake, and so does a racer who suddenly crosses the screen the other way. */
const CUT = .7, UNSEEN = 3, SAME_SIDE = 30, TOO_ALIKE = 1.6, TURNED_ROUND = 1.1;
/** How many rows of shots are kept at each moment of a cut. */
const KEPT = 60;
/** The last operator takes him this long before the line at the most (s), from behind the mats of the runout. */
const BEFORE = 2.4, OVER = [[8, .1], [20, .6], [35, 1], [100, 1], [140, .8]];

/** The racer `p` from the place x, z: how far (m), which way and how far from his front (degrees), how fast the lens turns after him (degrees a second). */
function seenFrom(x, z, p) {
  const dx = p.x - x, dz = p.z - z, flat = Math.hypot(dx, dz);
  return { flat, way: Math.atan2(dx, dz) * DEG, front: Math.acos(Math.max(-1, Math.min(1, -(p.vx * dx + p.vz * dz) / p.pace / flat))) * DEG, turns: (p.vx * dz - p.vz * dx) / flat / flat * DEG };
}
/** What a cut from a view of him to another one costs, when they are too alike or when he goes the other way across the picture. */
function alike(a, b) {
  const between = Math.abs((b.way - a.way + 540) % 360 - 180), across = q => Math.sin(q.front / DEG) * Math.sign(q.turns), turn = across(a) * across(b);
  return (between < SAME_SIDE ? TOO_ALIKE - 1.2 * between / SAME_SIDE : 0) + (turn < 0 ? TURNED_ROUND * Math.min(1, -turn * 3) : 0);
}
/** The operator of the finish: who sees him, without the arch, a tent or the snow between them, from as far above the line as can be until he has stopped. */
function atTheFinish(course, sight, path, state) {
  const c = finishCompound(course), last = path[path.length - 1], run = path.filter(p => p.t > last.t - BEFORE), fence = c.barrier(2), step = 1 / 120;
  for (let k = 1, t = 0; t < 11 && Math.hypot(state.vx, state.vz) > .5; k++) {
    t += step;
    stepFinishRunout(state, course, EQUIPMENT[course.id], step, t, 1, 0, 0);
    if (k % 12 === 0) run.push({ t: last.t + t, x: state.x, z: state.z, y: sight.ground(state.x, state.z), vx: state.vx, vz: state.vz, pace: Math.hypot(state.vx, state.vz) || 1 });
  }
  let best = null;
  for (let k = 1; k + 1 < fence.length; k++) for (const off of [3, 4.5, 6]) {
    // Down one side and up the other: outside is to the right of who walks along it.
    const [a, b] = fence[k - 1], [d, e] = fence[k + 1], l = Math.hypot(d - a, e - b), u = fence[k][0] - (e - b) / l * off, v = fence[k][1] + (d - a) / l * off;
    const x = c.line.x + u, z = c.line.z + v;
    if (v < 8 || !c.free(u, v, 1.8) || sight.room(x, z, ["finish", "person", "pylon", "house"]) < 1.9) continue;
    for (const tall of TALL) {
      const eye = [x, sight.ground(x, z) + tall, z];
      let value = 0, from = null;
      for (const p of run.toReversed()) {
        const { flat, front, turns } = seenFrom(x, z, p), sees = (aside, h) => !sight.hides(eye, [p.x + aside, p.y + h, p.z]);
        if (![.15, .75, 1.3].every(h => sees(0, h))) break;
        from = p;
        value += (p.pace < 6 ? 1 : line(FROM, front)) * line(OVER, flat) * line(TURNS, Math.abs(turns)) * (2 + sees(-6, .75) + sees(6, .75)) / 4;
      }
      // Cut to him above the line.
      if (from && from.z < course.length - 6 && (!best || value > best.value)) best = { value, from, x, z, u, v, tall, away: Math.hypot(from.x - x, from.z - z) };
    }
  }
  const { from, u, v, tall, away } = best;
  console.log(`  finish: from ${(last.t - from.t).toFixed(1)} s and ${(course.length - from.z).toFixed(0)} m above the line; ${u.toFixed(1)} m beside its middle, ${v.toFixed(1)} m below it, ${tall} m up, ${away.toFixed(0)} m away; he stops ${(run[run.length - 1].z - course.length).toFixed(0)} m below it, ${best.value.toFixed(0)} of ${run.length}`);
  return best;
}

const found = JSON.parse(readFileSync(PLACES, "utf8"));
for (const id of ids.length ? ids : ["SL", "GS", "SG", "DH"]) {
  const begun = performance.now(), course = await loadCourse(id), sight = new Sight(course), path = [];
  let state;
  drawnRun(id, (f, _course, _dt, own) => path.push({ t: f.t, x: f.x, z: f.z, y: sight.ground(f.x, f.z) + f.height, vx: f.vx, vz: f.vz, pace: Math.hypot((state = own, f.vx), f.vz) || 1 }), { stride: DT * 120 });
  const finish = atTheFinish(course, sight, path, state);
  while (path[path.length - 1].z > finish.from.z) path.pop();
  const N = path.length;
  const spots = [];
  for (let z = 18; z < course.length - 36; z += 12) for (const side of [-1, 1]) for (const behind of z < 60 ? [...NEARER, ...BEHIND] : BEHIND) {
    let x = courseCenterX(z, course) + side * (courseNetX(z, side, course) + behind);
    for (let k = 0; k < 80 && courseEdgeDistance(x, z, course) < behind; k++) x += side * .2;
    const steep = Math.hypot(sight.ground(x + 1.5, z) - sight.ground(x - 1.5, z), sight.ground(x, z + 1.5) - sight.ground(x, z - 1.5)) / 3;
    if (steep > .7 || courseEdgeDistance(x, z, course) < behind - .3 || sight.room(x, z) < ROOM) continue;
    for (const tall of TALL) {
      const eye = [x, sight.ground(x, z) + tall, z], nets = sight.nets(eye), own = { value: new Float32Array(N), seen: new Uint8Array(N), way: new Float32Array(N), net: new Uint8Array(N), front: new Float32Array(N), turns: new Float32Array(N), away: new Float32Array(N) };
      let good = 0;
      path.forEach((p, i) => {
        const { flat, way, front, turns } = seenFrom(x, z, p);
        own.away[i] = flat; own.way[i] = way; own.front[i] = front; own.turns[i] = turns;
        if (flat > 260 || flat < 6) return;
        const plain = line(FROM, front) * line(AWAY, flat) * line(TURNS, Math.abs(turns));
        if (plain < .05) return;
        // Helmet, hips, skis, and the hips of who skis two metres beside.
        const sx = p.vz / p.pace * 2, sz = -p.vx / p.pace * 2, points = [[0, 1.3], [0, .75], [0, .15], [1, .75], [-1, .75]];
        const clear = points.filter(([k, h]) => !sight.hides(eye, [p.x + k * sx, p.y + h, p.z + k * sz])).length;
        own.seen[i] = clear;
        if (!clear) return;
        const through = sight.throughNet(eye, [p.x, p.y + .5, p.z], nets);
        own.net[i] = through ? 1 : 0;
        own.value[i] = (clear / 5) ** 2 * plain * (through ? NET : 1) * (.85 + .15 * Math.min(1, sight.behind(eye, [p.x, p.y + 1, p.z]) / 300));
        good += own.value[i];
      });
      if (good > 15) spots.push({ x, z, side, behind, tall, ...own });
    }
  }
  const at = (s, i) => ({ way: s.way[i], front: s.front[i], turns: s.turns[i] });
  // The best row of shots. A cut comes between two gates, never at one.
  const first = 0, cuts = new Set([first, N - 1]);
  for (let i = first; i < N; i += 3) if (!course.gates.some(g => Math.abs(g.z - path[i].z) < path[i].pace * .16)) cuts.add(i);
  const rows = new Map([[first, [{ value: 0, shot: null, before: null, at: first }]]]), ends = [];
  for (const i of [...cuts].sort((a, b) => a - b)) {
    const row = rows.get(i)?.sort((a, b) => b.value - a.value).slice(0, KEPT);
    if (!row || i === N - 1) continue;
    for (const s of spots) {
      // In the gate of the start his skis may be behind the edge of the ramp.
      if (s.seen[i] < (i ? 5 : 3)) continue;
      let best = null;
      for (const r of row) {
        if (r.shot === s) continue;
        const value = r.value - (r.shot ? alike(at(r.shot, i), at(s, i)) : 0);
        if (!best || value > best.value) best = { value, before: r };
      }
      if (!best) continue;
      let sum = 0, unseen = 0;
      for (let j = i; j < N && (j - i) * DT <= LONGEST; j++) {
        sum += s.value[j] * DT;
        if (s.seen[j] < 5) unseen += DT * (1 - s.seen[j] / 6);
        if (unseen > .8) break;
        if ((j - i) * DT < SHORTEST || !cuts.has(j)) continue;
        const state = { value: best.value + sum - unseen * UNSEEN - CUT - Math.max(0, (j - i) * DT - LONG) * .25, shot: s, before: best.before, at: j };
        if (j === N - 1) { state.value -= alike(at(s, j), seenFrom(finish.x, finish.z, path[j])); ends.push(state); } else if (rows.has(j)) rows.get(j).push(state); else rows.set(j, [state]);
      }
    }
  }
  const shots = [];
  for (let e = ends.sort((a, b) => b.value - a.value)[0]; e?.shot; e = e.before) shots.unshift({ s: e.shot, a: e.before.at, b: e.at });
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  console.log(`${id}: ${shots.length} operators, ${spots.length} places looked from, picture ${(ends[0]?.value / (N - first) / DT).toFixed(2)} of 1, ${((performance.now() - begun) / 1000).toFixed(0)} s`);
  for (const { s, a, b } of shots) {
    const all = Array.from({ length: b - a + 1 }, (_, k) => a + k), away = all.map(i => s.away[i]);
    console.log(`  ${path[a].t.toFixed(1)} to ${path[b].t.toFixed(1)} s, z ${path[a].z.toFixed(0)} to ${path[b].z.toFixed(0)}: from z ${s.z}, side ${s.side}, ${s.behind} m behind the net, ${s.tall} m up; ${away[0].toFixed(0)}, ${Math.min(...away).toFixed(0)}, ${away.at(-1).toFixed(0)} m away; from ${s.front[a].toFixed(0)} to ${s.front[b].toFixed(0)} deg; turns ${Math.max(...all.map(i => Math.abs(s.turns[i]))).toFixed(0)} deg/s; seen ${(mean(all.map(i => s.seen[i])) / 5).toFixed(2)}, through the net ${(mean(all.map(i => s.net[i])) * 100).toFixed(0)} %`);
  }
  found[id] = { site: courseSite(course), at: [...shots.map(({ s, a }) => [path[a].z, s.x, s.z, s.tall]), [finish.from.z, finish.x, finish.z, finish.tall]].map(([from, x, z, tall]) => [+from.toFixed(1), +x.toFixed(2), +z.toFixed(2), tall]) };
}
if (!process.env.SHOW) writeFileSync(PLACES, `{\n${Object.entries(found).map(([id, v]) => `  ${JSON.stringify(id)}: {"site": ${JSON.stringify(v.site)}, "at": ${JSON.stringify(v.at).replaceAll(",", ", ")}}`).join(",\n")}\n}\n`);
await vite.close();
process.exit(0);
