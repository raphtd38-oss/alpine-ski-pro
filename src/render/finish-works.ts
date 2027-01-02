import * as pc from "playcanvas";
import { ARCH, banked, beside, CLEARED_M, onPlot, SHOULDER_M, STAND, TOWER, type FinishCompound, type Plot } from "../game/finish-compound";
import { beamY } from "../game/finish-timing";
import type { Course } from "../game/types";
import { type Kit, upright, within } from "./finish-kit";
import { STAGED, TENTS } from "./finish-plan";
import { archPanel, screenSign, valance } from "./finish-prints";
import { rng } from "./geometry";
import type { MeshData, V3 } from "./mesh-batch";
import type { Stand } from "./start-objects";
import type { Flag } from "./waving-flags";

/* How the finish is built, for the ground is nowhere level: where each thing of
 * the workshop goes, the scaffolding under the floors, and the snow banked up
 * round the others. Geometry only, so that the tests can check it. */

/** Lines of posts under a floor (m): `across` its front, to the right of who faces it, and `back` from it. */
export interface Frame {
  across: readonly number[]; back: readonly number[];
  /** Height of the floor over each of the lines `back`, and of the beams that run under it from one to the next. */
  top: readonly number[]; beam: readonly number[];
  /** Steps that stand on those beams: how far back, and how high. */
  steps?: readonly (readonly [number, number])[];
  /** Height of the snow under a place of the floor. */
  ground(across: number, back: number): number;
}
/** A place under a floor: across, height, back. */
type Under = readonly [number, number, number];
export interface Scaffold { tubes: { a: Under; b: Under; thick: boolean }[]; joints: Under[]; feet: Under[] }
/** Height of a jack over its board, from one storey to the next, and the least that a storey needs. */
const JACK = .24, STOREY = 2, LEAST = .45;
/** Tubes of a scaffold: posts, ledgers at the same heights all through, beams under the floor, short posts from them to its steps, and braces in its outer faces. */
export function scaffolding({ across, back, top, beam, steps = [], ground }: Frame): Scaffold {
  const tubes: Scaffold["tubes"] = [], joints: Under[] = [], feet: Under[] = [], last = [across.length - 1, back.length - 1];
  const foot = across.map(s => back.map(d => ground(s, d))), first = beam[0] - .13;
  /** Heights of the ledgers that a post meets. */
  const met = (i: number, j: number) => {
    const all: number[] = [];
    for (let k = Math.ceil((foot[i][j] + LEAST - first) / STOREY); first + k * STOREY < beam[j] - .03; k++) all.push(k);
    return all;
  };
  const height = (k: number) => first + k * STOREY, tube = (a: Under, b: Under, thick = false) => { tubes.push({ a, b, thick }); };
  across.forEach((s, i) => back.forEach((d, j) => {
    const outer = i === 0 || i === last[0] || j === 0 || j === last[1], own = met(i, j);
    feet.push([s, foot[i][j], d]);
    tube([s, foot[i][j] + JACK, d], [s, top[j] - .04, d]);
    if (outer) for (const k of own) joints.push([s, height(k), d]);
    for (const [ni, nj] of [[i + 1, j], [i, j + 1]] as const) {
      if (ni > last[0] || nj > last[1]) continue;
      const other = met(ni, nj), t = across[ni], e = back[nj], both = own.filter(k => other.includes(k));
      for (const k of both) tube([s, height(k), d], [t, height(k), e]);
      // Braces close the outer faces, every other bay in front and behind.
      const side = nj !== j && (i === 0 || i === last[0]), face = ni !== i && (j === 0 || j === last[1]) && i % 2 === 0;
      if (!side && !face) continue;
      for (const k of both) {
        const up = (k + j + i) % 2 === 0, [low, high]: Under[] = up ? [[s, height(k), d], [t, height(k + 1), e]] : [[t, height(k), e], [s, height(k + 1), d]];
        const lid = up ? beam[nj] : beam[j];
        if (height(k + 1) < lid - .03) tube(low, high);
      }
      // The lowest storey, down to the jacks.
      const k = both[0];
      if (k !== undefined && height(k) - Math.max(foot[i][j], foot[ni][nj]) > .9) tube([s, foot[i][j] + JACK + .08, d], [t, height(k), e]);
    }
    if (j < last[1]) tube([s, beam[j], d], [s, beam[j + 1], back[j + 1]], true);
  }));
  for (const [d, high] of steps) {
    const j = Math.max(0, back.findIndex((_, k) => k < last[1] && d <= back[k + 1])), under = beam[j] + (beam[j + 1] - beam[j]) * (d - back[j]) / (back[j + 1] - back[j]);
    for (const s of across) tube([s, under, d], [s, high - .04, d]);
  }
  return { tubes, joints, feet };
}

/** Rings of the snow round a level floor: share of the way from its shoulder to its foot, and how lumpy it is there. */
const RINGS = [[0, 0], [.06, .4], [.22, 1], [.45, 1], [.70, .9], [.90, .5], [1, 0]] as const;
/** Places round the rectangle of a plot and its corners, with the way out of it (in its own axes). */
function round(p: Plot) {
  const w = p.wide + SHOULDER_M, d = p.deep + SHOULDER_M, out: { x: number; z: number; ox: number; oz: number }[] = [];
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  corners.forEach(([sx, sz], q) => {
    const turn = [0, 1, 2, 3][q] * Math.PI / 2;
    for (let k = 0; k <= 6; k++) { const a = turn + k * Math.PI / 12; out.push({ x: sx * w, z: sz * d, ox: Math.cos(a), oz: Math.sin(a) }); }
    const [nx, nz] = corners[(q + 1) % 4], length = Math.hypot((nx - sx) * w, (nz - sz) * d), n = Math.max(2, Math.round(length / .45)), a = turn + Math.PI / 2;
    for (let k = 1; k < n; k++) out.push({ x: sx * w + (nx - sx) * w * k / n, z: sz * d + (nz - sz) * d * k / n, ox: Math.cos(a), oz: Math.sin(a) });
  });
  return out;
}
/** The snow banked up for a level floor: flat under it, falling away down to the ground, and no further than the mats.
 * Beside the tent below it was cut away with shovels: it falls steeply there, from a ring of its own. */
export function padMesh(p: Plot, c: FinishCompound, seed: number): MeshData {
  const positions: number[] = [], indices: number[] = [], edge: number[] = [], r = rng(seed), lumps = Array.from({ length: 512 }, r), places = round(p), own = c.pads.indexOf(p);
  const lump = (i: number, j: number) => lumps[(i * 7 + j * 131) % 512] * .5 + lumps[(Math.floor(i / 3) * 13 + j * 57) % 512] * .5 - .45;
  const world = (u: number, y: number, v: number) => { positions.push(c.line.x + u, y, c.line.z + v); return positions.length / 3 - 1; };
  const middle = world(p.u, p.level, p.v);
  places.forEach(({ x, z, ox, oz }, i) => {
    /** Out of the plot by `d` metres. */
    const at = (d: number) => onPlot(p, x + ox * d, z + oz * d), bare = (d: number) => { const [u, v] = at(d); return c.snow(u, v) < c.ground(u, v) + .004 || c.heap(own, u, v) < c.ground(u, v); };
    /** Where it was cut away for another floor, `d` metres out. */
    const shovelled = (d: number) => { const [u, v] = at(d); return c.cleared(own, u, v) < banked(p, u, v); };
    const within = (d: number) => { const [u, v] = at(d); return c.pads.some((q, k) => k !== own && beside(q, u, v) < CLEARED_M); };
    let reach = 0;
    while (reach < 7 && !bare(reach + .1) && !within(reach)) reach += .1;
    let bend = 0;
    while (bend < reach + .1 && !shovelled(bend)) bend += .02;
    const steep = bend < reach + .08, end = (share: number) => !steep ? share * (reach + .1) : share < .7 ? share / .7 * bend : bend + (share - .7) / .3 * (reach + .1 - bend);
    const [eu, ev] = at(reach + .1), cut = c.heap(own, eu, ev) > c.ground(eu, ev) + .1 || within(reach + .1), sunk = c.heap(own, eu, ev) - .3;
    RINGS.forEach(([share, rough], j) => {
      const d = end(share), [u, v] = at(d), high = Math.max(c.heap(own, u, v), c.ground(u, v) - .03), last = j === RINGS.length - 1;
      const n = world(u, last && cut ? sunk : high + (last ? .035 : rough * .16 * lump(i, j) * Math.min(1, reach)), v);
      if (last) edge.push(n);
    });
    // Shovels and boots have spread its foot: there it thins out into the snow of the place, on an uneven line.
    let spread = cut ? 0 : .3 + 1.1 * (lumps[(i + 5) % 512] + 2 * lumps[(i + 6) % 512] + lumps[(i + 7) % 512]) / 4;
    // Not through the mats, nor up the slope that the floor was dug into.
    while (spread > 0 && (c.amid(...at(reach + .1 + spread)) !== c.amid(p.u, p.v) || c.ground(...at(reach + .1 + spread)) > p.level)) spread -= .1;
    for (const share of [.5, 1]) {
      const [u, v] = at(reach + .1 + Math.max(0, spread) * share), n = world(u, cut ? sunk : c.ground(u, v) + (share < 1 ? .014 : -.02), v);
      edge.push(n);
    }
  });
  const across = RINGS.length + 2, n = places.length;
  for (let i = 0; i < n; i++) {
    const a = 1 + i * across, b = 1 + (i + 1) % n * across;
    indices.push(middle, b, a);
    for (let j = 0; j < across - 1; j++) indices.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
  }
  const normals = Array.from(pc.calculateNormals(positions, indices)), uvs: number[] = [];
  // Its foot lies in the snow around it and takes its light.
  for (const k of edge) {
    const u = positions[3 * k] - c.line.x, v = positions[3 * k + 2] - c.line.z, e = .4, slope = [c.ground(u - e, v) - c.ground(u + e, v), 2 * e, c.ground(u, v - e) - c.ground(u, v + e)], l = Math.hypot(...slope);
    slope.forEach((s, q) => { normals[3 * k + q] = s / l; });
  }
  for (let k = 0; k < positions.length; k += 3) uvs.push(positions[k] / 2, positions[k + 2] / 3);
  return { positions, normals, uvs, indices };
}

/** Lengths of the workshop (m): how thick the girder is, how wide a panel of the arch as it was laced, and the half of a clock's picture. */
const GIRDER = .47, PANEL = 5.5;
export const CLOCK = { wide: 1.6, high: .3 } as const;
/** Tubes, joints and jacks under a floor that starts `front` metres before the origin of `s`. `under`: the height of the
 * snow under a point of the world; `fine`: with the joints and the feet. */
function prop(kit: Kit, under: (p: V3) => number, fine: boolean, s: Stand, front: number, yaw: number, frame: Omit<Frame, "ground">) {
  const place = (a: number, y: number, d: number): V3 => { const [x, , z] = within(s, a, 0, front - d).at; return [x, y, z]; }, small = { detail: true } as const;
  const { tubes, joints, feet } = scaffolding({ ...frame, ground: (a, d) => under(place(a, 0, d)) });
  for (const { a, b, thick } of tubes) kit.tube(place(...a), place(...b), thick ? .042 : undefined);
  if (!fine) return;
  for (const j of joints) kit.put("rosette", upright(place(...j), yaw), small);
  for (const f of feet) for (const thing of ["jack", "board"]) kit.put(thing, upright(place(...f), yaw), small);
}
/** The ladder of the file goes down from a floor of TOWER.deck metres. A taller one takes a second length, seven rungs lower: how far down and out. */
const LONGER = [-1.931, -.337] as const;
/** A floor for cameras on its scaffold: planks, rails with printed nets, a ladder behind. `deck`: the middle of the planks; `tall`: their height over the snow (m). */
export function raiseTower(kit: Kit, deck: Stand, yaw: number, tall: number, under: (p: V3) => number, fine: boolean) {
  const h = TOWER.half - .02, level = deck.at[1];
  kit.put("tower", deck);
  for (let k = 0; k === 0 || TOWER.deck - LONGER[0] * (k - 1) < tall; k++) kit.put("ladder", { ...deck, at: within(deck, 0, LONGER[0] * k, LONGER[1] * k).at });
  prop(kit, under, fine, deck, h, yaw, { across: [-h, h], back: [0, 2 * h], top: [level, level], beam: [level - .09, level - .09] });
  for (const x of [-h, h]) for (const z of [-h, h]) kit.tube(within(deck, x, -.1, z).at, within(deck, x, 1.12, z).at);
  for (const y of [.55, 1.1]) for (const [x, z] of [[1, 0], [-1, 0], [0, 1]]) kit.tube(within(deck, x ? x * h : -h, y, z ? z * h : -h).at, within(deck, x ? x * h : h, y, z ? z * h : h).at);
}

/** Sets every object of the finish. `fine`: with the joints and feet of the scaffolding.
 * The clocks and the flags are drawn by who shows them: here is where they are. */
export function raiseFinish(kit: Kit, course: Course, c: FinishCompound, fine: boolean): { clocks: Stand[]; flags: Flag[] } {
  const { line, ground, standSide } = c;
  /** World position of a point of the layout, and the snow under a point of the world. */
  const at = (u: number, v: number, y: number): V3 => [line.x + u, y, line.z + v], under = ([x, , z]: V3) => ground(x - line.x, z - line.z);
  /** What stands on a plot: its axes, its origin on its floor. */
  const on = (p: Plot) => upright(at(p.u, p.v, p.level), p.yaw), small = { detail: true } as const;

  const scaffold = (s: Stand, front: number, yaw: number, frame: Omit<Frame, "ground">) => prop(kit, under, fine, s, front, yaw, frame);

  // --- the arch: two towers of lattice girder, and between them a printed header over the line
  const half = line.half + ARCH.beside, highest = Math.max(...Array.from({ length: 13 }, (_, k) => ground((k / 6 - 1) * half, 0)));
  const low = highest + ARCH.clear, high = low + ARCH.height, beam = high - .16;
  for (const p of c.archTowers) {
    const out = Math.sign(p.u), foot = ground(p.u, 0);
    kit.girder(at(p.u, 0, foot - .1), at(p.u, 0, high + .95));
    kit.put("block", upright(at(p.u, 0, beam)));
    kit.put("hoist", upright(at(p.u, 0, high + .95), Math.PI / 2), small);
    kit.put("tower pad", upright(at(p.u, 0, foot - .06), out * Math.PI / 2));
  }
  for (const { u, v, yaw } of c.stays) {
    const y = c.snow(u, v);
    kit.put("ballast", upright(at(u, v, y - .1), yaw), small);
    kit.tube(at(Math.sign(u) * half, 0, beam + .2), at(u, v, y + .55), .009);
  }
  // It hangs in panels, an even number of them, from the girder to a tube under it.
  const free = 2 * (half - .36), n = Math.max(2, 2 * Math.round(free / PANEL / 2)), wide = free / n, size = (wide - .06) / PANEL;
  kit.girder(at(-half + .31, 0, beam), at(half - .31, 0, beam));
  for (const z of [-1, 1]) for (let k = 0; k < n; k++) {
    const u = -free / 2 + (k + .5) * wide, s = upright(at(z * u, z * (GIRDER / 2 + .075), (low + high) / 2), z > 0 ? 0 : Math.PI);
    kit.put("arch web", { ...s, x: [s.x[0] * size, 0, s.x[2] * size] }, { faces: { "arch web": archPanel(k / n, (k + 1) / n) } });
    kit.tube(at(u - wide / 2, z * GIRDER / 2, low + .06), at(u + wide / 2, z * GIRDER / 2, low + .06));
  }
  for (let k = 0; k <= n; k++) {
    const u = Math.max(-half + .33, Math.min(half - .33, -free / 2 + k * wide));
    for (const z of [-1, 1]) kit.tube(at(u, z * GIRDER / 2, low + .06), at(u, z * GIRDER / 2, beam));
    kit.tube(at(u, -GIRDER / 2, low + .06), at(u, GIRDER / 2, low + .06));
  }
  // Lamps cannot be read from both sides: two clocks, back to back.
  const clocks = [-1, 1].map(z => upright(at(0, z * .16, low - .74), z > 0 ? 0 : Math.PI));
  for (const s of clocks) kit.put("clock", s);

  // --- the two posts of the line: photocells for both timing systems, foam behind them, and the lead to the cabin
  for (const side of [-1, 1]) {
    const u = side * line.half, x = line.x + u, inward = side > 0 ? Math.PI : 0, foam = u + side * .36;
    kit.put("cells", upright([x, beamY(course, x, "a"), line.z], inward));
    kit.put("post", upright(at(foam, 0, ground(foam, 0) - .05), inward));
  }
  const near = -standSide * (line.half + .2), [cu, cv] = onPlot(c.cabin, .2, c.cabin.deep + .02), lead: V3[] = [];
  for (let k = 0; k <= 14; k++) {
    const t = k / 14, u = near + (cu - near) * t, v = .12 + (cv - .12) * t + .35 * Math.sin(t * 5) * Math.sin(Math.PI * t);
    lead.push(at(u, v, c.snow(u, v) + .012));
  }
  kit.cable([...lead, at(cu, cv, c.cabin.level + .1)]);

  // --- the stands, nine rows on their scaffolding, and the flags behind them
  const flags: Flag[] = [], last = STAND.rows - 1, depth = STAND.rows * STAND.rowDepth, side = STAND.width / 2 - .02;
  for (const b of [...c.endStand, ...c.sideStand]) {
    // The beams slope under the steps, and a short post stands on them for each step.
    const s = upright(at(b.u, b.v, b.level), b.facing), step = (d: number) => b.level + Math.min(last, Math.floor(d / STAND.rowDepth)) * STAND.rowRise;
    const back = [0, 3, 6, 9].map(r => r === 9 ? depth - .02 : r * STAND.rowDepth + .03), slope = (d: number) => b.level + (d / STAND.rowDepth - 1) * STAND.rowRise - .07;
    kit.put("terrace", s);
    scaffold(s, 0, b.facing, { across: [-side, -4.67, -2.63, -.6, .6, 2.63, 4.67, side], back, top: back.map(step), beam: back.map(slope),
      steps: Array.from({ length: STAND.rows }, (_, r) => [r * STAND.rowDepth + .03, b.level + r * STAND.rowRise] as const).filter((_, r) => r % 3) });
    for (const x of [-.36, .02, .4]) {
      const foot = within(s, x * STAND.width, last * STAND.rowRise - 1.2, -depth - .08).at, head: V3 = [foot[0], foot[1] + 6.15, foot[2]];
      kit.tube(foot, head, .026);
      flags.push({ at: head, yaw: .55, phase: flags.length * 1.7, nation: flags.length });
    }
  }

  // --- the giant screen on two lattice towers
  const { width, height } = c.screen, hung = 2.9 + height / 2, wall = upright(at(c.screen.u, c.screen.v, ground(c.screen.u, c.screen.v) + hung), c.screenFacing);
  const on_ = (x: number, z: number, y: number): V3 => { const p = within(wall, x, 0, z).at; return [p[0], under(p) + y, p[2]]; }, by = (x: number, y: number, z: number) => within(wall, x, y, z).at;
  kit.put("wall of light", wall);
  const roof = height / 2 + .45;
  for (const x of [-width * .31, width * .31]) {
    kit.girder(on_(x, -.62, -.1), by(x, roof + .3, -.62));
    for (const dx of [-.3, .3]) kit.tube(by(x, .6, -.86), on_(x + dx, -3.1, .5), .03);
    for (const z of [-2.7, -3.6]) kit.put("ballast", upright(on_(x, z, -.1), c.screenFacing + .06), small);
  }
  kit.girder(by(-width / 2 - .75, roof, -.62), by(width / 2 + .75, roof, -.62));
  for (const x of [-1, 1]) {
    kit.put("screen web", within(wall, x * 2.62, -height / 2 - .56, -.05), { faces: { "screen web": screenSign(x > 0) } });
    for (let k = 0; k < 4; k++) kit.put("speaker", within(wall, x * (width / 2 + .62), height / 2 - .1 - k * .29, -.16 - k * k * .012), small);
    for (const y of [-height / 2 - .12, -height / 2 - 1]) kit.tube(by(0, y, -.09), by(x * (width / 2 + .05), y, -.09), .02);
  }

  // --- what stands on banked snow: the tents, each for somebody else, the timekeepers' cabin on its blocks, the stage of the best time
  const furnish = (s: Stand, things: typeof STAGED) => { for (const [thing, x, z, yaw] of things) kit.put(thing, within(s, x, 0, z, yaw), small); };
  c.tents.forEach((p, k) => {
    const { title, things } = TENTS[k % TENTS.length];
    kit.put("tent", on(p), { faces: { valance: valance(title) } });
    furnish(on(p), things);
  });
  kit.put("cabin", on(c.cabin));
  for (const x of [-2.4, 0, 2.4]) for (const z of [-.85, .85]) kit.put("ballast", within(on(c.cabin), x, -.605, z), small);
  kit.put("stage", on(c.corner));
  furnish(on(c.corner), STAGED);
  c.pads.forEach((p, k) => kit.pile("snow").pour(padMesh(p, c, 311 + 17 * k)));

  // --- the tower of the finish camera, turned up the hill
  const deck = on(c.tower);
  raiseTower(kit, deck, c.tower.yaw, TOWER.deck, under, fine);
  kit.put("roof camera", deck);
  return { clocks, flags };
}
