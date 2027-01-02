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
const { courseCenterX, courseEdgeDistance, courseNetX, courseSite } = await load("/src/game/course.ts"), { CROSSING } = await load("/src/game/tv-camera.ts");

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

const found = JSON.parse(readFileSync(PLACES, "utf8"));
for (const id of ids.length ? ids : ["SL", "GS", "SG", "DH"]) {
  const begun = performance.now(), course = await loadCourse(id), sight = new Sight(course), path = [];
  drawnRun(id, f => path.push({ t: f.t, x: f.x, z: f.z, y: sight.ground(f.x, f.z) + f.height, vx: f.vx, vz: f.vz, pace: Math.hypot(f.vx, f.vz) || 1 }), { stride: DT * 120 });
  // The operator of the finish takes him a little above the line.
  while (path[path.length - 2].z > course.length - CROSSING[id]) path.pop();
  const N = path.length;
  const spots = [];
  for (let z = 18; z < course.length - 36; z += 12) for (const side of [-1, 1]) for (const behind of z < 60 ? [...NEARER, ...BEHIND] : BEHIND) {
    let x = courseCenterX(z, course) + side * (courseNetX(z, side, course) + behind);
    for (let k = 0; k < 80 && courseEdgeDistance(x, z, course) < behind; k++) x += side * .2;
    const steep = Math.hypot(sight.ground(x + 1.5, z) - sight.ground(x - 1.5, z), sight.ground(x, z + 1.5) - sight.ground(x, z - 1.5)) / 3;
    if (steep > .7 || courseEdgeDistance(x, z, course) < behind - .3 || sight.room(x, z) < ROOM) continue;
    for (const tall of TALL) {
      const eye = [x, sight.ground(x, z) + tall, z], nets = sight.nets(eye), own = { value: new Float32Array(N), seen: new Uint8Array(N), way: new Float32Array(N), net: new Uint8Array(N), from: new Float32Array(N), turns: new Float32Array(N), away: new Float32Array(N) };
      let good = 0;
      path.forEach((p, i) => {
        const dx = p.x - x, dz = p.z - z, flat = Math.hypot(dx, dz);
        own.away[i] = flat; own.way[i] = Math.atan2(dx, dz) * DEG;
        if (flat > 260 || flat < 6) return;
        own.from[i] = Math.acos(Math.max(-1, Math.min(1, -(p.vx * dx + p.vz * dz) / p.pace / flat))) * DEG;
        own.turns[i] = (p.vx * dz - p.vz * dx) / flat / flat * DEG;
        const plain = line(FROM, own.from[i]) * line(AWAY, flat) * line(TURNS, Math.abs(own.turns[i]));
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
        let value = r.value;
        if (r.shot === s) continue;
        if (r.shot) {
          const between = Math.abs((s.way[i] - r.shot.way[i] + 540) % 360 - 180), across = q => Math.sin(q.from[i] / DEG) * Math.sign(q.turns[i]), turn = across(r.shot) * across(s);
          if (between < SAME_SIDE) value -= TOO_ALIKE - 1.2 * between / SAME_SIDE;
          if (turn < 0) value -= TURNED_ROUND * Math.min(1, -turn * 3);
        }
        if (!best || value > best.value) best = { value, before: r };
      }
      if (!best) continue;
      let sum = 0, unseen = 0;
      for (let j = i; j < N && (j - i) * DT <= LONGEST; j++) {
        sum += s.value[j] * DT;
        if (s.seen[j] < 5) unseen += DT * (1 - s.seen[j] / 6);
        if (unseen > .8) break;
        if (j < N - 1 && ((j - i) * DT < SHORTEST || !cuts.has(j))) continue;
        const state = { value: best.value + sum - unseen * UNSEEN - CUT - Math.max(0, (j - i) * DT - LONG) * .25, shot: s, before: best.before, at: j };
        if (j === N - 1) ends.push(state); else if (rows.has(j)) rows.get(j).push(state); else rows.set(j, [state]);
      }
    }
  }
  const shots = [];
  for (let e = ends.sort((a, b) => b.value - a.value)[0]; e?.shot; e = e.before) shots.unshift({ s: e.shot, a: e.before.at, b: e.at });
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  console.log(`${id}: ${shots.length} operators, ${spots.length} places looked from, picture ${(ends[0]?.value / (N - first) / DT).toFixed(2)} of 1, ${((performance.now() - begun) / 1000).toFixed(0)} s`);
  for (const { s, a, b } of shots) {
    const all = Array.from({ length: b - a + 1 }, (_, k) => a + k), away = all.map(i => s.away[i]);
    console.log(`  ${path[a].t.toFixed(1)} to ${path[b].t.toFixed(1)} s, z ${path[a].z.toFixed(0)} to ${path[b].z.toFixed(0)}: from z ${s.z}, side ${s.side}, ${s.behind} m behind the net, ${s.tall} m up; ${away[0].toFixed(0)}, ${Math.min(...away).toFixed(0)}, ${away.at(-1).toFixed(0)} m away; from ${s.from[a].toFixed(0)} to ${s.from[b].toFixed(0)} deg; turns ${Math.max(...all.map(i => Math.abs(s.turns[i]))).toFixed(0)} deg/s; seen ${(mean(all.map(i => s.seen[i])) / 5).toFixed(2)}, through the net ${(mean(all.map(i => s.net[i])) * 100).toFixed(0)} %`);
  }
  found[id] = { site: courseSite(course), at: shots.map(({ s, a }) => [+path[a].z.toFixed(1), +s.x.toFixed(2), s.z, s.tall]) };
}
if (!process.env.SHOW) writeFileSync(PLACES, `{\n${Object.entries(found).map(([id, v]) => `  ${JSON.stringify(id)}: {"site": ${JSON.stringify(v.site)}, "at": ${JSON.stringify(v.at).replaceAll(",", ", ")}}`).join(",\n")}\n}\n`);
await vite.close();
process.exit(0);
